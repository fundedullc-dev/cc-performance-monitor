# Dev Tower Performance Diagnostic Dashboard — Implementation Plan

## Context

When Claude Code slows down, diagnosing whether the bottleneck is local (memory leak, disk I/O, Defender) or remote (Anthropic API) requires 10+ manual PowerShell commands. This dashboard provides instant, at-a-glance diagnosis with historical trends, per-project cost tracking, and one-click remediation actions.

**Key findings from exploration:**
- Claude Code logs are at `~/.claude/projects/{PROJECT_KEY}/{SESSION_ID}.jsonl` (NOT `~/.config/claude/logs/`)
- No `costUSD` field in logs — must calculate from token counts x model pricing
- Deduplication needed: multiple `assistant` records share same `message.id` (streaming chunks); keep highest `output_tokens`
- 7 project folders, 138 JSONL files currently on machine
- Node v25.6.0, all PowerShell perf counters confirmed working
- Dependencies already installed: express@5.2.1, ws@8.19.0, chokidar@5.0.0, open@11.0.0, uplot@1.6.32

---

## Architecture

Two HTTP servers from one Node process:
- **Port 3847**: Dashboard (Express static + WebSocket + REST API)
- **Port 4318**: OTLP receiver (lightweight Express for Claude Code telemetry)

Data collection via PowerShell script spawned on interval. Log parsing incremental with byte-offset cursors.

---

## File Structure

```
src/
  index.js                      # Entry point — wires everything, starts both servers
  server/
    app.js                      # Express 5 app factory
    websocket.js                # WebSocket server (ws)
    routes/
      api.js                    # REST API: /api/metrics, /api/projects, /api/export
      otlp.js                   # OTLP receiver on port 4318
  collectors/
    collector.ps1               # PowerShell: CPU, RAM, disk, processes, network, API latency
    spawn.js                    # Node wrapper: spawns collector.ps1 on interval
  parsers/
    session-parser.js           # Claude Code JSONL log parser (incremental, deduplicated)
    cost-engine.js              # Model pricing table + cost calculation
  config/
    defaults.js                 # Default config values + thresholds
    manager.js                  # Config load/save/watch with chokidar
  utils/
    paths.js                    # APPDATA path resolution + ensureDataDirs()
    jsonl.js                    # JSONL append/rotate/read utilities
    logger.js                   # Simple structured logger
  public/
    index.html                  # Single-page dashboard shell (7 panels)
    css/
      dashboard.css             # Dark theme, grid layout, responsive
    js/
      app.js                    # Frontend entry: init panels, WebSocket, layout toggle
      ws-client.js              # WebSocket client with reconnect
      state-store.js            # Central state + event emitter
      chart-factory.js          # uPlot wrapper: sparkline, line, area, bar presets
      donut.js                  # CSS conic-gradient donut chart helper
      utils.js                  # Formatting (bytes, duration, currency), clipboard, DOM
      panels/
        system-health.js        # Panel 1: traffic-light tiles + sparklines
        claude-monitor.js       # Panel 2: per-instance bars, growth rate, kill buttons
        network-api.js          # Panel 3: latency chart, status badge, diagnostic text
        disk-io.js              # Panel 4: drive bars, latency sparklines, top I/O
        otel-telemetry.js       # Panel 5: sessions, tokens, burn rate, cache
        token-cost.js           # Panel 6: sortable table, area chart, donut, deep-dive
        diagnostic-actions.js   # Panel 7: contextual action cards, copy report
    vendor/
      uPlot.iife.min.js        # ~50KB charting library
      uPlot.min.css
```

**Total: 14 backend files + 14 frontend files + 1 PowerShell script**

---

## Key Technical Decisions

| Decision | Choice | Why |
|----------|--------|-----|
| Module system | ESM (`"type": "module"`) | chokidar@5 and open@11 are ESM-only |
| Charting | uPlot (~48KB) | 5x smaller than Chart.js, built for time-series, <500KB budget |
| Donut chart | CSS conic-gradient | uPlot doesn't support pie/donut; ~30 lines JS |
| Frontend framework | Vanilla JS (ES modules) | No build tools, browser-native module resolution |
| Data flow | WebSocket push + REST for mutations | Real-time updates without polling; phase changes via POST |
| Log deduplication | Keep highest `output_tokens` per `message.id` | Streaming chunks share message ID |
| Incremental parsing | Byte-offset cursors in `parse-cursors.json` | Avoids re-parsing 60MB+ on each scan |

---

## Claude Code Log Format

Logs at `~/.claude/projects/{PROJECT_KEY}/{SESSION_ID}.jsonl`. Each line is JSON.

**Assistant message (the ones we parse for cost):**
```json
{
  "type": "assistant",
  "sessionId": "uuid",
  "timestamp": "2026-02-06T17:39:49.671Z",
  "message": {
    "model": "claude-opus-4-6",
    "id": "msg_01AxhxgZkdUVgtxUhT3TiPTW",
    "role": "assistant",
    "stop_reason": "end_turn",
    "usage": {
      "input_tokens": 3,
      "output_tokens": 2,
      "cache_creation_input_tokens": 36186,
      "cache_read_input_tokens": 0
    }
  }
}
```

Multiple entries share the same `message.id` (streaming). Keep highest `output_tokens`.

---

## Data at Runtime (`%APPDATA%\cc-performance-monitor\`)

```
config.json                     # User config (merged with defaults)
metrics/
  current.json                  # Latest collector snapshot
  history.jsonl                 # Append-only history (rotated at 50MB)
state/
  parse-cursors.json            # Byte offsets for incremental JSONL parsing
telemetry/
  telemetry.jsonl               # OTLP received data
logs/
  app.log                       # Application log
```

---

## Model Pricing Table

```
claude-opus-4-6:    $15/MTok in, $75/MTok out, $18.75/MTok cache-write, $1.50/MTok cache-read
claude-sonnet-4-5:  $3/MTok in, $15/MTok out, $3.75/MTok cache-write, $0.30/MTok cache-read
claude-haiku-4-5:   $0.80/MTok in, $4/MTok out, $1/MTok cache-write, $0.08/MTok cache-read
```

Model IDs normalized by stripping `-YYYYMMDD` suffix.

---

## Implementation Waves

### Wave 1: Foundation + Data Collection [COMPLETED]
**Files:** `utils/paths.js`, `utils/jsonl.js`, `utils/logger.js`, `config/defaults.js`, `config/manager.js`, `collectors/collector.ps1`, `collectors/spawn.js`
**Also:** Updated `package.json` to `"type": "module"`, added scripts, `npm install uplot`

### Wave 2: Parsers + Cost Engine [COMPLETED]
**Files:** `parsers/cost-engine.js`, `parsers/session-parser.js`

### Wave 3: Server + API [NOT STARTED]
**Files:** `server/app.js`, `server/websocket.js`, `server/routes/api.js`, `server/routes/otlp.js`, `index.js`

**Details:**
- `server/app.js` — Express 5 app factory. Serves `src/public/` as static files. Mounts API routes at `/api/` and OTLP routes.
- `server/websocket.js` — Creates a WebSocket server (ws library) attached to the Express HTTP server. Broadcasts metrics snapshots and parser results to all connected clients. Exports `createWebSocketServer(httpServer)` returning `{ broadcast(type, data) }`.
- `server/routes/api.js` — Express Router with:
  - `GET /api/metrics` — returns latest collector snapshot
  - `GET /api/metrics/history?minutes=60` — returns recent history from JSONL
  - `GET /api/projects` — returns latest parser scan results (per-project costs/tokens)
  - `GET /api/config` — returns current config
  - `POST /api/config` — updates config.json
  - `POST /api/actions/kill-process` — kills a process by PID (`process.kill()`)
  - `GET /api/export` — exports all data as JSON download
- `server/routes/otlp.js` — Express Router on separate port 4318. `POST /v1/traces` accepts OTLP trace data, appends to `telemetry/telemetry.jsonl`.
- `index.js` — Entry point that:
  1. Calls `ensureDataDirs()`
  2. Calls `loadConfig()`
  3. Creates Express app via `app.js`
  4. Attaches WebSocket server
  5. Starts collector via `startCollector(config)` — on each snapshot, broadcasts via WebSocket
  6. Starts parser via `startParser(config)` — on each scan, broadcasts via WebSocket
  7. Starts OTLP server on port 4318
  8. Starts dashboard server on port 3847
  9. Opens browser via `open('http://localhost:3847')`

**Verify:** `npm start` → Express on :3847, OTLP on :4318, WebSocket pushes collector data

### Wave 4: Dashboard UI — Layout + Infrastructure [NOT STARTED]
**Files:** `public/index.html`, `public/css/dashboard.css`, `public/js/app.js`, `public/js/ws-client.js`, `public/js/state-store.js`, `public/js/chart-factory.js`, `public/js/donut.js`, `public/js/utils.js`
**Also:** Copy uPlot files into `public/vendor/`

**Details:**
- `index.html` — Single-page dashboard shell with 7 panel containers in a CSS grid. Loads uPlot CSS, dashboard.css, and JS modules. Dark theme. Header with title, connection status indicator, and sidebar toggle.
- `dashboard.css` — Dark theme (#1a1a2e background, #16213e panels), CSS grid layout (3-column default, sidebar mode at 400px width for embedding), panel collapse/expand, responsive breakpoints, traffic-light colors (green/amber/red), skeleton loading states.
- `app.js` — Frontend entry point. Imports all panel modules, initializes WebSocket client, state store, and each panel. Handles layout toggle (grid vs sidebar mode).
- `ws-client.js` — WebSocket client with auto-reconnect (exponential backoff). Parses incoming messages by type and dispatches to state store. Exports `createWsClient(url)` with `{ on(type, cb), send(data), getStatus() }`.
- `state-store.js` — Central state object + event emitter pattern. Stores latest metrics, history arrays (capped at N entries for charting), parser results. Exports `createStore()` with `{ update(type, data), get(key), on(event, cb) }`.
- `chart-factory.js` — uPlot wrapper with preset creators: `createSparkline(el, opts)`, `createTimeSeries(el, opts)`, `createAreaChart(el, opts)`, `createBarChart(el, opts)`. Each returns uPlot instance. Auto-resize on container resize via ResizeObserver.
- `donut.js` — CSS conic-gradient donut chart. `createDonut(el, segments)` where segments = `[{ label, value, color }]`. Returns `{ update(segments) }`.
- `utils.js` — Formatting helpers: `fmtBytes(n)`, `fmtDuration(ms)`, `fmtCurrency(usd)`, `fmtPercent(n)`, `fmtNumber(n)`, `copyToClipboard(text)`, `el(tag, attrs, children)` DOM helper.

**Verify:** Open http://localhost:3847, 7 empty panels render in dark theme grid, WebSocket connects

### Wave 5: Dashboard Panels [NOT STARTED]
**Files:** All 7 panel modules in `public/js/panels/`

Build order:
1. `system-health.js` — Panel 1: Traffic-light tiles for CPU, RAM, Defender status. Each tile shows current value, status color (green/amber/red based on thresholds), and a sparkline of recent history. Tiles: CPU %, RAM %, Defender status, API status.
2. `claude-monitor.js` — Panel 2: Shows all Claude/Node/Code processes. Horizontal bars for memory usage per process. Growth rate indicator (MB/min). Kill button per process (calls POST /api/actions/kill-process). Sort by memory descending.
3. `network-api.js` — Panel 3: API latency time-series chart. Current latency with status badge (green/amber/red). Diagnostic text: "API reachable, latency normal" or "High latency — possible Anthropic slowdown" or "Unreachable — check network".
4. `disk-io.js` — Panel 4: Per-drive usage bars with color coding. Free space in GB. Latency sparklines if available from collector. Top I/O processes table.
5. `otel-telemetry.js` — Panel 5: Active session count. Token progress bars (input vs output). Burn rate (tokens/min). Cache hit ratio visualization.
6. `token-cost.js` — Panel 6: Sortable table of projects (columns: project name, sessions, input tokens, output tokens, cache tokens, cost). Stacked area chart of cost over time by model. Donut chart of cost by model. Click project row for deep-dive modal. Export button (CSV).
7. `diagnostic-actions.js` — Panel 7: Contextual action cards that appear based on current state. Examples: "High RAM — kill process X?", "Defender active — consider exclusion", "API slow — check status page". Copy full diagnostic report button (copies formatted text to clipboard).

**Each panel module** exports `createXxxPanel(container, store)` that:
- Subscribes to relevant state store events
- Creates DOM structure inside container
- Updates on each new data push
- Returns `{ destroy() }` for cleanup

**Verify:** All panels render with real data; sidebar mode works at 400px; panels collapse/expand

### Wave 6: Polish + Packaging [NOT STARTED]
- Loading states (skeleton tiles before first data arrives)
- Error states (WebSocket disconnected overlay with reconnect countdown)
- `npm run install-service` / `uninstall-service` for Windows Scheduled Task
- Page weight audit (<500KB total)
- Update CLAUDE.md with actual project documentation

---

## Human Checkpoints

1. **After Wave 1:** Verify collector runs and produces valid JSON on the Dev Tower
2. **After Wave 3:** Verify `npm start` brings up both servers, WebSocket pushes data
3. **After Wave 4:** Review dashboard layout, confirm sidebar mode (400px) works
4. **After Wave 5:** All panels populated with real data; cost tracker matches ccusage output
5. **After Wave 6:** Full integration test — run for 4+ hours

---

## Performance Budget

| Component | CPU | RAM |
|-----------|-----|-----|
| PowerShell collector (per run) | <2% for <5s | <100MB peak |
| Express + WebSocket | <0.5% | <80MB |
| OTLP receiver | <0.5% | <50MB |
| Browser tab | <1% | <150MB |
| **Total** | **<2% steady** | **<300MB steady** |

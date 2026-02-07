# CC Performance Monitor

> **Purpose:** Real-time diagnostic dashboard for monitoring Claude Code performance, system health, and per-project token costs on Windows.

## Project Overview

A self-hosted Node.js dashboard that diagnoses whether Claude Code slowdowns are local (memory leaks, disk I/O, Windows Defender) or remote (Anthropic API latency). Provides instant at-a-glance system health, per-process memory tracking, API latency charting, and per-project cost tracking with historical trends.

This is a personal utility — not part of the Fund EDU ecosystem.

## Architecture

Single Node.js process running two HTTP servers:
- **Port 3847** — Express 5 dashboard (static files + WebSocket + REST API)
- **Port 4318** — OTLP trace receiver for Claude Code telemetry

Data pipeline:
1. **PowerShell collector** (`collector.ps1`) spawned on 5s interval — gathers CPU, RAM, disk, processes, network latency, Defender status
2. **Session parser** incrementally reads Claude Code JSONL logs (`~/.claude/projects/`) with byte-offset cursors, deduplicates streaming chunks, calculates costs from token counts
3. **WebSocket** pushes real-time snapshots to the browser dashboard
4. **7-panel dashboard** (vanilla JS + uPlot charts) renders everything in a dark-themed grid

No build tools. ESM throughout (`"type": "module"`). Browser-native ES modules for frontend.

## Domain-Specific Rules

- **ESM only** — chokidar@5 and open@11 require ESM. All imports use `.js` extensions.
- **No build step** — Frontend uses browser-native ES module imports. No bundler.
- **uPlot for charts** — Not Chart.js. uPlot is 5x smaller and purpose-built for time-series.
- **Donut charts** use CSS `conic-gradient`, not a charting library.
- **PowerShell collector** must work with PowerShell 5.1+ (Windows built-in). No PowerShell 7 features.
- **Log deduplication** — Claude Code logs have multiple entries per `message.id` (streaming chunks). Always keep the entry with highest `output_tokens`.
- **Incremental parsing** — Never re-parse entire log files. Use byte-offset cursors stored in `parse-cursors.json`.
- **Page weight budget** — Total frontend < 500KB (uPlot ~48KB + CSS + JS).
- **Performance budget** — < 2% CPU steady state, < 300MB RAM total.

## File Locations

```
src/
  index.js                  # Entry point
  server/
    app.js                  # Express 5 app factory
    websocket.js            # WebSocket server (ws)
    routes/
      api.js                # REST API endpoints
      otlp.js               # OTLP receiver (port 4318)
  collectors/
    collector.ps1           # PowerShell system metrics collector
    spawn.js                # Node wrapper for collector
  parsers/
    session-parser.js       # Claude Code JSONL log parser
    cost-engine.js          # Model pricing + cost calculation
  config/
    defaults.js             # Default config + thresholds
    manager.js              # Config load/watch with chokidar
  utils/
    paths.js                # APPDATA paths + ensureDataDirs()
    jsonl.js                # JSONL file utilities
    logger.js               # Structured logger
  public/                   # Static frontend (served by Express)
    index.html
    css/dashboard.css
    js/                     # ES module frontend code
      panels/               # 7 dashboard panel modules
    vendor/                 # uPlot library files
```

Runtime data stored at `%APPDATA%\cc-performance-monitor\`:
- `config.json` — User config (merged with defaults)
- `metrics/current.json` — Latest collector snapshot
- `metrics/history.jsonl` — Append-only metric history (rotated at 50MB)
- `state/parse-cursors.json` — Byte offsets for incremental log parsing
- `telemetry/telemetry.jsonl` — OTLP trace data
- `logs/app.log` — Application log

## Integrations

- **Claude Code JSONL logs** — Read from `~/.claude/projects/{PROJECT_KEY}/{SESSION_ID}.jsonl`
- **Anthropic API** — HEAD request to `https://api.anthropic.com/v1/messages` for latency check (no auth needed)
- **Windows WMI/CIM** — `Get-CimInstance` for CPU, RAM, disk metrics
- **Windows Defender** — `Get-MpPreference` for real-time protection status
- **OTLP** — Receives OpenTelemetry traces on port 4318

## Commands

```bash
npm start          # Start dashboard (production)
npm run dev        # Start with --watch (auto-restart on changes)
```

## Implementation Status

See `PLAN.md` for the full implementation plan and `PROGRESS.md` for current status.

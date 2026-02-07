# PRD: Dev Tower Performance Diagnostic Dashboard

**Version:** 1.0  
**Created:** February 6, 2026  
**Target Platform:** Windows 11 Pro (Ryzen 9 9950X / 192GB DDR5 / RTX A2000)  
**Primary User:** Chris â€” Fund EDU development workstation  
**Execution Strategy:** Claude Code (Interactive + Subagents for UI components)

---

## 1. Problem Statement

When Claude Code slows to a crawl after several hours of use, diagnosing whether the bottleneck is local (memory leak, disk I/O, Windows Defender, WSL2 resource theft) or remote (Anthropic API congestion, model switchover, rate limiting) currently requires running 10+ separate PowerShell commands, mentally correlating the results, and knowing what "normal" looks like for each metric. This process takes 5-10 minutes of manual CLI work every time performance degrades â€” time that could be spent actually working.

### What Happens Today

1. Claude Code becomes sluggish or unresponsive
2. Chris opens Task Manager (basic view only, no historical data)
3. Runs individual PowerShell commands to check memory, CPU, disk, network
4. Manually checks status.anthropic.com in a browser
5. Tries to correlate findings across multiple terminal windows
6. By the time diagnosis is complete, the issue may have resolved or worsened

### What Should Happen

1. Claude Code becomes sluggish
2. Chris glances at an always-visible, lightweight dashboard
3. Dashboard shows at-a-glance status: green/yellow/red for each subsystem
4. Root cause is immediately apparent: "API latency: 3200ms" or "node.exe: 28GB RAM"
5. Dashboard suggests specific remediation action
6. Total time to diagnose: <5 seconds

---

## 2. Goals

- **Instant diagnosis**: Identify whether slowdowns are local or remote within 5 seconds of looking at the dashboard
- **Zero-overhead monitoring**: Dashboard must consume <1% CPU and <200MB RAM at all times â€” it must NOT contribute to the problem it's diagnosing
- **Historical context**: Show trends over time so Chris can see when metrics started degrading, not just current snapshot
- **Actionable remediation**: For each problem state, show the specific command or action to fix it
- **Portable and self-contained**: Single application, no external database dependencies, no cloud services

---

## 3. Architecture Overview

```
â”Œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”
â”‚                Dev Tower Diagnostic Dashboard                 â”‚
â”‚                      (Web App)                                â”‚
â”œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¬â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¤
â”‚  System  â”‚  Claude  â”‚ Network/ â”‚   Disk   â”‚   Token/Cost    â”‚
â”‚  Health  â”‚  Code    â”‚   API    â”‚   I/O    â”‚   Tracker       â”‚
â”‚  Panel   â”‚  Monitor â”‚  Panel   â”‚  Panel   â”‚  (per-project)  â”‚
â”œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¤
â”‚   OTEL Telemetry Panel   â”‚   Diagnostic Actions Panel       â”‚
â”œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”´â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¤
â”‚              PowerShell Data Collector Service                â”‚
â”‚            (Scheduled task, runs every 10-30 sec)            â”‚
â”œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¤
â”‚   Claude Code JSONL Log Parser (per-project cost tracking)   â”‚
â”‚   Reads: ~/.claude/projects/*/  â†’  Writes: project-costs.jsonâ”‚
â”œâ”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”¤
â”‚              Local JSON File Store                            â”‚
â”‚   metrics/current.json  â”‚  metrics/history.jsonl  (24hr)     â”‚
â”‚   project-costs.json    â”‚  project-tags.json                 â”‚
â””â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”˜
```

### Two-Process Architecture (Critical Design Decision)

**Why not a single process?** A web dashboard running PowerShell from Node.js would require constant child process spawning, which is heavyweight on Windows. Instead:

1. **Data Collector** â€” A lightweight PowerShell script runs on a scheduled interval (configurable: 10s, 30s, 60s), writes JSON snapshots to a local file. Consumes ~50MB RAM briefly during collection, then exits. Can also run as a persistent background service.
2. **Dashboard UI** â€” An Electron app (or local HTML+JS served by a tiny Express server) reads the JSON file and renders visualizations. Consumes ~100-150MB RAM steady state.

**Alternative: Pure Web Dashboard** â€” If Electron overhead is a concern, the dashboard can be a single HTML file opened in a browser tab, reading from a local WebSocket server or polling a local JSON file. This approach uses an already-running browser process rather than spawning a new Electron instance.

---

## 4. Existing Tools & Ecosystem Research

### What Already Exists (and what it doesn't cover)

| Tool | What It Does | What It Doesn't Do |
|------|-------------|-------------------|
| **ccusage** (npm) | Token usage, cost tracking from Claude Code logs | No system performance metrics, no API latency |
| **Claude-Code-Usage-Monitor** (pip) | Real-time token burn rate, session limits | No Windows system monitoring, terminal-only |
| **claude-code-otel** (Docker) | Full OpenTelemetry â†’ Prometheus â†’ Grafana stack | Heavyweight (4+ containers), overkill for solo dev |
| **cc-metrics** (npm + RethinkDB) | OTLP receiver + web dashboard | Requires RethinkDB, focused on tokens not system |
| **claude_telemetry** (pip) | OpenTelemetry wrapper for Claude CLI | Logging only, no dashboard, no system metrics |
| **SigNoz / Datadog** | Enterprise Claude Code monitoring | Cloud services, team-focused, not local system |
| **PSSystemDiagnostics** (PowerShell) | Windows system diagnostics module | No dashboard, no Claude Code awareness, no history |
| **Windows Task Manager** | Real-time process view | No history, no Claude Code grouping, no API checks |
| **Resource Monitor** | Detailed system resource view | No history, no automation, no alerting |

### The Gap

**No existing tool combines Windows system health monitoring with Claude Code process tracking and Anthropic API latency monitoring in a single lightweight dashboard.** The closest options (claude-code-otel / Grafana stack) require running 4+ Docker containers that themselves consume significant resources â€” exactly the opposite of what's needed when diagnosing performance problems.

### Tools to Leverage (Not Reinvent)

| Component | Use From | Why |
|-----------|----------|-----|
| Claude Code log parsing | ccusage approach | Proven `.jsonl` log format parsing for token/cost data |
| Claude Code OpenTelemetry | Anthropic's built-in OTEL | Official telemetry export, enable with env vars |
| Windows perf counters | PowerShell Get-Counter | Native, zero-install, comprehensive |
| Process monitoring | PowerShell Get-Process | Native, lightweight |
| API latency testing | PowerShell Invoke-WebRequest | No dependencies needed |

---

## 5. Repos & Tools to Install Before Building

### Required (Must Have)

```powershell
# Node.js 20+ (should already be installed per Day 2 guide)
node --version  # Verify >= 20

# Initialize the project
mkdir D:\repos\personal\utilities\cc-performance-monitor
cd D:\repos\personal\utilities\cc-performance-monitor
npm init -y

# Core dependencies
npm install express ws            # Local web server + WebSocket for real-time updates
npm install open                  # Auto-open browser on launch
npm install recharts react react-dom  # If building React UI (optional - can use vanilla JS)

# For Electron path (optional - heavier but dedicated window)
npm install electron --save-dev
```

### Recommended GitHub Repos to Reference

**Also install ccusage for cross-validation during development:**
```powershell
# Run without installing â€” use to verify your parser matches their output
npx ccusage@latest daily --instances --json
npx ccusage@latest session --json
```

| Repo | URL | What to Take From It |
|------|-----|---------------------|
| ccusage | https://github.com/ryoppippi/ccusage | JSONL log parsing, per-project grouping (`--instances`), cost calculation with model pricing, token deduplication logic |
| Claude-Code-Usage-Monitor | https://github.com/Maciek-roboblog/Claude-Code-Usage-Monitor | Token burn rate calculation, 5-hour billing window logic, P90-based limit estimation |
| claude-code-otel | https://github.com/ColeMurray/claude-code-otel | Grafana dashboard layout inspiration, metric definitions, OTEL collector config |
| claude-code-log | https://github.com/daaain/claude-code-log | JSONL schema documentation, session-to-project mapping, token-per-message extraction |
| clog (JSONL viewer) | https://github.com/HillviewCap/clog | Canonical JSONL line format with all fields documented (usage, costUSD, sessionId, cwd) |
| PSSystemDiagnostics | https://github.com/jimbrig/PSSystemDiagnostics | PowerShell diagnostic patterns for Windows 11 |
| mon | https://github.com/soheilpro/mon | Lightweight perf counter monitoring with thresholds |

### Claude Code Plugins & MCP Servers (Relevant)

| Plugin/MCP | Purpose | Install |
|------------|---------|---------|
| **perf** (Composio plugin) | Performance analysis and optimization | `claude --plugin-dir ./perf` from awesome-claude-plugins |
| **Memory MCP** | Knowledge graph persistent memory | Available via MCP registry |
| **Supabase MCP** | If you want to store historical metrics in Supabase | `claude mcp add supabase` |

### Claude Code Telemetry Setup (Enable Before Building)

This gives the dashboard access to Claude Code's own performance metrics:

```powershell
# Add to your PowerShell profile ($PROFILE) or set in Claude Code settings
$env:CLAUDE_CODE_ENABLE_TELEMETRY = "1"
$env:OTEL_METRICS_EXPORTER = "otlp"
$env:OTEL_LOGS_EXPORTER = "otlp"
$env:OTEL_EXPORTER_OTLP_PROTOCOL = "http/json"
$env:OTEL_EXPORTER_OTLP_ENDPOINT = "http://localhost:4318"
$env:OTEL_METRIC_EXPORT_INTERVAL = "30000"   # 30 seconds
$env:OTEL_LOGS_EXPORT_INTERVAL = "5000"      # 5 seconds
```

Or add to `~/.claude/settings.json`:
```json
{
  "env": {
    "CLAUDE_CODE_ENABLE_TELEMETRY": "1",
    "OTEL_METRICS_EXPORTER": "otlp",
    "OTEL_LOGS_EXPORTER": "otlp",
    "OTEL_EXPORTER_OTLP_PROTOCOL": "http/json",
    "OTEL_EXPORTER_OTLP_ENDPOINT": "http://localhost:4318",
    "OTEL_METRIC_EXPORT_INTERVAL": "30000",
    "OTEL_LOGS_EXPORT_INTERVAL": "5000"
  }
}
```

### Windows Defender Exclusions (Do Before Development)

```powershell
# Run as Administrator â€” exclude the project directory and Node
Add-MpPreference -ExclusionPath "D:\repos\personal\utilities\cc-performance-monitor"
Add-MpPreference -ExclusionPath "$env:USERPROFILE\.claude"
Add-MpPreference -ExclusionProcess "node.exe"
Add-MpPreference -ExclusionProcess "claude.exe"
```

---

## 6. Feature Specification

### Panel 1: System Health Overview

**Purpose:** At-a-glance system resource status with traffic-light indicators.

**Metrics collected (via PowerShell):**

| Metric | Source | Green | Yellow | Red |
|--------|--------|-------|--------|-----|
| CPU Usage | `Get-Counter '\Processor(_Total)\% Processor Time'` | <60% | 60-85% | >85% |
| RAM Used | `Get-CimInstance Win32_OperatingSystem` | <70% (134GB) | 70-85% | >85% (163GB) |
| RAM Available | Calculated | >57GB | 28-57GB | <28GB |
| WSL2 Memory | `wsl -e free -b` | <20GB (within limit) | 15-20GB | >20GB (limit exceeded) |
| Page File Usage | `Get-Counter '\Paging File(*)\% Usage'` | <25% | 25-75% | >75% |
| CPU Temperature | WMI or HWiNFO shared memory | <75Â°C | 75-85Â°C | >85Â°C |
| System Uptime | `Get-CimInstance Win32_OperatingSystem` | Display only | >7 days (suggest restart) | >14 days |

**Visualization:** Grid of colored tiles, each showing metric name, current value, and trend arrow (â†‘â†“â†’).

### Panel 2: Claude Code Process Monitor

**Purpose:** Track all Claude Code / Node.js instances, detect memory leaks, show session health.

**Metrics collected:**

| Metric | Source | Green | Yellow | Red |
|--------|--------|-------|--------|-----|
| Per-instance RAM | `Get-Process` filtered for node/claude/electron | <15GB | 15-25GB | >25GB |
| Instance count | Process count | Display only | â€” | â€” |
| Total Claude RAM | Sum of all instances | <60GB | 60-100GB | >100GB |
| Longest running instance | Process start time | <3 hours | 3-6 hours | >6 hours |
| Memory growth rate | Calculated from history | <500MB/hr | 500MB-2GB/hr | >2GB/hr |

**Visualization:** 
- Horizontal bar chart showing each Claude Code instance's RAM usage
- Instances sorted by memory (largest first)
- Each bar colored by health status
- "Time alive" shown next to each instance
- Memory trend sparkline for each instance over last hour

**Remediation actions:**
- "Restart instance" button (shows PID and kill command to copy)
- "Restart all instances" command
- Memory growth rate warning with threshold indicator

### Panel 3: Network & API Status

**Purpose:** Determine if slowdowns are server-side (Anthropic) or local.

**Metrics collected:**

| Metric | Source | Green | Yellow | Red |
|--------|--------|-------|--------|-----|
| API Latency | HEAD request to api.anthropic.com | <300ms | 300-1000ms | >1000ms or timeout |
| API Reachability | HTTP status code | 200 | 4xx | 5xx or timeout |
| Anthropic Status | Scrape status.anthropic.com RSS/API | No incidents | Investigating | Identified/Active |
| Network latency (general) | Ping 8.8.8.8 | <20ms | 20-100ms | >100ms |
| DNS Resolution | Resolve api.anthropic.com | <50ms | 50-200ms | >200ms |
| Tailscale Status | `tailscale status` (if installed) | Connected | â€” | Disconnected |

**Visualization:**
- API latency chart (line graph, last 2 hours)
- Current status badge: "API: Healthy" / "API: Degraded" / "API: Down"
- Anthropic status page incidents inline
- Network vs API latency comparison (to distinguish local network issues from Anthropic issues)

**Key diagnostic logic:**
```
IF api_latency > 1000ms AND network_latency < 50ms:
    â†’ "Anthropic API is slow. This is server-side, not your machine."
IF api_latency > 1000ms AND network_latency > 100ms:
    â†’ "Your network connection is slow. Check WiFi/Ethernet."
IF api_latency < 300ms AND claude_code_slow:
    â†’ "API is responsive. Check local resources (memory, disk)."
```

### Panel 4: Disk & I/O Performance

**Purpose:** Detect disk bottlenecks (Windows Defender scanning, WSL2 disk thrashing, SSD degradation).

**Metrics collected:**

| Metric | Source | Green | Yellow | Red |
|--------|--------|-------|--------|-----|
| C: Drive free space | `Get-Volume` | >500GB | 200-500GB | <200GB |
| D: Drive free space | `Get-Volume` | >500GB | 200-500GB | <200GB |
| Disk read latency | `Get-Counter '\PhysicalDisk\Avg. Disk sec/Read'` | <5ms | 5-20ms | >20ms |
| Disk write latency | `Get-Counter '\PhysicalDisk\Avg. Disk sec/Write'` | <5ms | 5-20ms | >20ms |
| Disk queue depth | `Get-Counter '\PhysicalDisk\Current Disk Queue Length'` | <2 | 2-5 | >5 |
| Top disk consumers | Resource Monitor equivalent | Display top 5 | â€” | â€” |
| Docker disk usage | `docker system df` (if Docker running) | <50GB | 50-80GB | >80GB |

**Visualization:**
- Drive usage bars (C: and D:)
- Latency sparklines
- Top I/O processes table (sortable)

### Panel 5: Claude Code Telemetry (OTEL Integration)

**Purpose:** Track token usage, session costs, model performance, and burn rate.

**Metrics collected (via OTLP receiver or log file parsing):**

| Metric | Source | Display |
|--------|--------|---------|
| Active sessions | OTEL events or process count | Count with model names |
| Tokens consumed (current session) | OTEL metrics or `.jsonl` logs | Progress bar to limit |
| Token burn rate | Calculated | Tokens/minute |
| Estimated time to limit | Calculated from burn rate | Minutes remaining |
| Cost (today) | Calculated from tokens Ã— model pricing | Dollar amount |
| Model in use | OTEL attributes or log parsing | Model name (Opus 4.6, Sonnet 4.5, etc.) |
| API errors (last hour) | OTEL events | Count with types |
| Cache hit rate | OTEL metrics | Percentage |

**Data sources (in priority order):**
1. **OTLP receiver** â€” If `CLAUDE_CODE_ENABLE_TELEMETRY=1` is set, the dashboard runs a lightweight OTLP HTTP receiver on port 4318 to receive metrics directly from Claude Code
2. **Log file parsing** â€” Falls back to reading `~/.config/claude/logs/*.jsonl` files (ccusage approach)
3. **Process inference** â€” Bare minimum: detect running Claude Code processes and estimate from memory/CPU usage

### Panel 6: Token & Cost Tracker (Per-Project Attribution)

**Purpose:** Track the total cost of *building* each app/agent vs. the ongoing cost of *operating* it. Answer questions like "How much did it cost to build the lead scoring system?" and "How much does the daily enrichment pipeline cost to run?"

**Why this matters:** When you're building multiple systems (lead scoring, enrichment pipeline, safety SaaS prototype), knowing the true development cost per project informs decisions about which projects are worth continuing, when a system is getting too expensive to iterate on, and what the expected operational cost will be before you deploy.

**Data source:** Claude Code stores session logs as `.jsonl` files organized by project:

```
~/.claude/projects/
â”œâ”€â”€ D-repos-fund-edu-lead-scoring/         â† Project path encoded in folder name
â”‚   â”œâ”€â”€ abc123.jsonl                        â† Session 1
â”‚   â”œâ”€â”€ def456.jsonl                        â† Session 2
â”‚   â””â”€â”€ ...
â”œâ”€â”€ D-repos-fund-edu-enrichment-pipeline/
â”‚   â””â”€â”€ ...
â””â”€â”€ D-repos-personal-safety-saas/
    â””â”€â”€ ...
```

Each JSONL line contains:
```json
{
  "sessionId": "abc123",
  "timestamp": "2026-02-06T14:30:00Z",
  "message": {
    "role": "assistant",
    "usage": {
      "input_tokens": 15420,
      "output_tokens": 3200,
      "cache_creation_input_tokens": 8000,
      "cache_read_input_tokens": 12000
    }
  },
  "costUSD": 0.0847
}
```

**Metrics tracked:**

| Metric | Granularity | Description |
|--------|-------------|-------------|
| Total tokens (by project) | Per-project lifetime | Cumulative input + output + cache tokens for each project |
| Total cost (by project) | Per-project lifetime | Cumulative estimated cost in USD |
| Development vs. Operation | Per-project, user-tagged | Tokens/cost attributed to "building" vs. "running" the system |
| Daily/weekly/monthly cost | Per-project, time-series | Trend lines showing cost trajectory per project |
| Cost per model | Per-project, per-model | Breakdown by Opus/Sonnet/Haiku usage |
| Session count | Per-project | How many Claude Code sessions this project has consumed |
| Avg tokens per session | Per-project | Efficiency metric â€” are sessions getting larger or smaller? |
| Token burn rate | Per-project, real-time | Current session consumption speed |

**Development vs. Operation classification:**

This is the novel part. The dashboard maintains a simple tagging system:

```json
// %APPDATA%/cc-performance-monitor/project-tags.json
{
  "D-repos-fund-edu-lead-scoring": {
    "display_name": "Lead Scoring",
    "category": "fund-edu",
    "phase": "development",        // "development" | "operation" | "maintenance"
    "phase_changed": "2026-02-06",
    "phase_history": [
      { "phase": "development", "start": "2026-01-15", "end": null }
    ]
  },
  "D-repos-fund-edu-enrichment-pipeline": {
    "display_name": "Enrichment Pipeline",
    "category": "fund-edu", 
    "phase": "operation",
    "phase_changed": "2026-02-01",
    "phase_history": [
      { "phase": "development", "start": "2026-01-10", "end": "2026-02-01" },
      { "phase": "operation", "start": "2026-02-01", "end": null }
    ]
  }
}
```

When Chris changes a project's phase from "development" to "operation," all subsequent token usage is attributed to operational cost. Historical data stays attributed to its original phase. This creates two distinct cost totals: "cost to build" and "cost to run."

**Visualization:**

1. **Project cost table** â€” Sortable table showing all projects with columns: Project Name, Category, Phase, Dev Tokens, Dev Cost, Ops Tokens, Ops Cost, Total Cost, Last Active
2. **Cost over time chart** â€” Stacked area chart showing daily cost by project (last 30/60/90 days)
3. **Development vs. Operation donut chart** â€” Split of total spend between building and running
4. **Project deep-dive** (click to expand) â€” Per-project detail showing:
   - Daily token consumption bar chart
   - Model usage breakdown (pie chart)
   - Session list with timestamps, duration, and cost
   - Phase timeline (when it was "development" vs "operation")
5. **Category rollup** â€” Group projects by category (fund-edu, personal, safety-saas) for total category cost
6. **Running total ticker** â€” Always-visible counter showing today's total cost across all projects

**Dashboard actions:**
- "Set Phase" dropdown per project (Development â†’ Operation â†’ Maintenance)
- "Add Project Tag" for new projects that appear in logs
- "Export Cost Report" â€” CSV/JSON of all project costs for a date range
- "Compare Projects" â€” Side-by-side cost comparison of selected projects

### Panel 7: Diagnostic Actions & Remediation

**Purpose:** One-click (or one-copy) fixes for common issues.

**Always visible:**
- "Copy All Diagnostics" button â€” generates a full diagnostic report as text for sharing/pasting
- "Refresh Now" button â€” force immediate data collection

**Contextual actions (shown when relevant thresholds are hit):**

| Condition | Action Shown | Command |
|-----------|-------------|---------|
| Claude Code instance >25GB RAM | "Kill bloated instance" | `Stop-Process -Id {PID} -Force` |
| All instances >15GB avg | "Restart all Claude Code" | Script to kill all and show restart instructions |
| API latency >1s | "Check Anthropic Status" | Link to status.anthropic.com + model switch suggestion |
| WSL2 over memory limit | "Restart WSL2" | `wsl --shutdown` |
| Disk latency >20ms | "Check Defender exclusions" | `Get-MpPreference | Select ExclusionPath` |
| Docker disk >80GB | "Prune Docker" | `docker system prune -a` |
| System uptime >7 days | "Consider restarting" | Informational only |
| CPU temp >85Â°C | "Check cooling" | Informational + link to HWiNFO |
| Page file >75% | "Memory pressure high" | Top memory consumers + kill suggestions |

---

## 7. User Stories

### US-001: PowerShell Data Collector Script

**Description:** Create a PowerShell script that collects all system metrics and writes them to a JSON file.

**Acceptance Criteria:**
- [ ] Script collects: CPU%, RAM (total/used/free), per-process memory for node/claude/electron processes, disk space (C: and D:), disk latency, WSL2 memory usage, API latency to api.anthropic.com, network latency to 8.8.8.8, Docker container status
- [ ] Output is a single JSON file at `%APPDATA%\cc-performance-monitor\metrics\current.json`
- [ ] Historical snapshots appended to `%APPDATA%\cc-performance-monitor\metrics\history.jsonl` (one JSON object per line)
- [ ] History file auto-rotates at 50MB (deletes oldest entries)
- [ ] Script completes in <5 seconds on the Dev Tower
- [ ] Script handles errors gracefully (if Docker not running, WSL not running, etc. â€” returns null for those metrics, doesn't crash)
- [ ] Verify: `powershell -File collector.ps1; Get-Content "$env:APPDATA\cc-performance-monitor\metrics\current.json" | ConvertFrom-Json`

**Technical Notes:**
- Use `Get-Counter` with `-SampleInterval 1 -MaxSamples 1` for quick samples
- Use `Test-Connection` with `-Count 1 -TimeoutSeconds 3` for ping
- Use `[System.Net.HttpWebRequest]` for API latency (more accurate than Invoke-WebRequest)
- Wrap each metric collection in try/catch â€” partial data is better than no data

### US-002: OTLP Receiver for Claude Code Telemetry

**Description:** Create a lightweight HTTP endpoint that receives OpenTelemetry metrics and events from Claude Code.

**Acceptance Criteria:**
- [ ] Express server listens on port 4318 for OTLP HTTP/JSON protocol
- [ ] Receives and parses `/v1/metrics` endpoint (Claude Code metrics)
- [ ] Receives and parses `/v1/logs` endpoint (Claude Code events)
- [ ] Stores parsed telemetry in memory (last 1000 data points) and appends to `telemetry.jsonl`
- [ ] Handles `claude_code.api_request`, `claude_code.user_prompt`, `claude_code.tool_result` events
- [ ] Extracts token counts, model names, latency, error types from OTEL attributes
- [ ] Server starts in <2 seconds, consumes <50MB RAM steady state
- [ ] Verify: Set OTEL env vars, run Claude Code, check `telemetry.jsonl` has entries

### US-003: Claude Code Log File Parser (Fallback)

**Description:** Parse Claude Code's local `.jsonl` log files for token usage and session data when OTEL is not configured.

**Acceptance Criteria:**
- [ ] Reads from `~/.config/claude/logs/*.jsonl` (standard Claude Code log location on Windows: `%USERPROFILE%\.config\claude\logs\`)
- [ ] Extracts: session IDs, token counts (input/output/cache), model used, timestamps, costs
- [ ] Calculates: burn rate (tokens/minute), estimated time to session limit, daily/weekly cost
- [ ] Handles log rotation (new files appearing, old files being deleted)
- [ ] File watcher detects new log entries without polling (use fs.watch or chokidar)
- [ ] Verify: `node log-parser.js --test` outputs parsed summary of current day's sessions

### US-004: Dashboard Web UI â€” Layout and Navigation

**Description:** Create the main dashboard interface with panel layout, auto-refresh, and responsive design.

**Acceptance Criteria:**
- [ ] Single HTML page served by Express on `http://localhost:3847` (unusual port to avoid conflicts)
- [ ] 7-panel grid layout: System Health, Claude Code Monitor, Network/API, Disk I/O, Telemetry, Token/Cost Tracker, Actions
- [ ] Auto-refreshes every 10 seconds via WebSocket connection to server
- [ ] Dark theme by default (easier on eyes during long dev sessions, matches terminal aesthetic)
- [ ] Panels collapse/expand on click for detail views
- [ ] Total page weight <500KB (no heavy frameworks â€” use vanilla JS or Preact, not full React)
- [ ] "Always on top" option when opened as a separate window
- [ ] Responsive to window size: can run as a small sidebar (~400px wide) or full-screen
- [ ] Verify: Open `http://localhost:3847`, all 7 panels render with mock data

### US-005: System Health Panel Visualization

**Description:** Render the system health metrics with traffic-light indicators and trend sparklines.

**Acceptance Criteria:**
- [ ] Displays: CPU%, RAM used/total, RAM available, WSL2 memory, page file %, CPU temp (if available), uptime
- [ ] Each metric shows: current value, status color (green/yellow/red), trend arrow, mini sparkline (last 30 min)
- [ ] Thresholds match specification in Section 6 Panel 1
- [ ] Clicking a metric expands to show full 2-hour history chart
- [ ] "RAM breakdown" sub-view: pie chart showing Claude Code vs Browser vs Docker vs Other
- [ ] Verify: Dashboard shows real data from collector; change thresholds to confirm color coding works

### US-006: Claude Code Process Monitor Panel

**Description:** Display per-instance Claude Code memory usage with leak detection.

**Acceptance Criteria:**
- [ ] Lists all running processes matching: node, claude, electron (with smart grouping â€” each Claude Code instance may spawn multiple node.exe processes)
- [ ] Per-instance display: PID, RAM usage (GB), time running, memory growth rate
- [ ] Horizontal bar chart colored by health status
- [ ] Memory growth rate calculated from 10-minute rolling window
- [ ] "Memory leak detected" warning when growth rate >2GB/hr sustained for >15 minutes
- [ ] "Kill" button next to each instance (copies `Stop-Process -Id {PID}` to clipboard)
- [ ] Verify: Launch 2+ Claude Code instances, confirm they appear separately with correct RAM readings

### US-007: Network & API Status Panel

**Description:** Show API health with latency history and diagnostic logic.

**Acceptance Criteria:**
- [ ] API latency line chart (last 2 hours, 30-second intervals)
- [ ] Current status badge with color coding per specification
- [ ] Anthropic status page integration (fetch from status.anthropic.com RSS or API)
- [ ] Network vs API latency comparison display
- [ ] Diagnostic conclusion text based on logic in Section 6 Panel 3
- [ ] "Model status" indicator showing if specific models (Opus, Sonnet) are reported as degraded
- [ ] Verify: Simulate high API latency, confirm diagnostic text changes appropriately

### US-008: Disk I/O Panel

**Description:** Display storage health and identify I/O bottlenecks.

**Acceptance Criteria:**
- [ ] Drive usage bars for C: and D: with free space in GB
- [ ] Disk latency sparklines (read and write, last 30 minutes)
- [ ] Top 5 disk I/O processes table
- [ ] Docker disk usage (if Docker is running)
- [ ] Warning for Defender exclusion status: checks if `D:\repos` and `~/.claude` are excluded
- [ ] Verify: Dashboard shows real drive data; latency sparklines update

### US-009: Telemetry Panel (Claude Code OTEL Data)

**Description:** Display Claude Code session, token, and cost metrics from OTEL or log parsing.

**Acceptance Criteria:**
- [ ] Shows active session count with model names
- [ ] Token usage progress bar (current session vs estimated limit)
- [ ] Burn rate display (tokens/minute) with projection
- [ ] Cost tracker (today's estimated spend)
- [ ] API error count and types (last hour)
- [ ] Cache hit rate percentage
- [ ] Falls back gracefully: OTEL â†’ log parsing â†’ process inference
- [ ] Verify: With OTEL enabled, real metrics appear; without OTEL, log parsing provides data

### US-010: Diagnostic Actions Panel

**Description:** Contextual remediation actions and diagnostic export.

**Acceptance Criteria:**
- [ ] "Copy Full Diagnostic Report" button generates a formatted text report of all current metrics
- [ ] "Force Refresh" button triggers immediate data collection
- [ ] Contextual action cards appear/disappear based on current metric thresholds
- [ ] Each action card shows: problem description, recommended fix, copy-to-clipboard command
- [ ] Action cards prioritized by severity (red actions shown first)
- [ ] Actions list matches specification in Section 6 Panel 7
- [ ] Verify: Simulate threshold breaches, confirm correct action cards appear

### US-013: Project Token/Cost Log Parser

**Description:** Parse Claude Code's per-project JSONL log files to extract token usage, costs, and session data attributed to each project.

**Acceptance Criteria:**
- [ ] Scans `%USERPROFILE%\.claude\projects\` directory for all project folders
- [ ] Parses each `*.jsonl` file within project folders, extracting: sessionId, timestamp, input_tokens, output_tokens, cache_creation_input_tokens, cache_read_input_tokens, costUSD, model name
- [ ] Aggregates tokens and cost per project (folder name â†’ project key)
- [ ] Aggregates per day, per week, per month per project
- [ ] Calculates per-model breakdown within each project (Opus vs Sonnet vs Haiku)
- [ ] Handles large log directories efficiently (>1000 JSONL files) â€” uses streaming parse, not load-all-into-memory
- [ ] Deduplicates entries by message UUID to prevent double-counting
- [ ] Outputs structured data to `%APPDATA%\cc-performance-monitor\metrics\project-costs.json`
- [ ] Incremental parsing: tracks last-parsed position per file, only processes new entries on subsequent runs
- [ ] Verify: `node project-cost-parser.js --test` outputs JSON matching `npx ccusage daily --instances --json` for same time period

### US-014: Project Tagging & Phase Management

**Description:** Allow Chris to tag projects with display names, categories, and lifecycle phases (development/operation/maintenance) to distinguish "cost to build" from "cost to run."

**Acceptance Criteria:**
- [ ] Reads/writes `%APPDATA%\cc-performance-monitor\project-tags.json`
- [ ] Auto-discovers new projects from log directory and adds them with default values (display_name derived from folder name, phase: "development")
- [ ] API endpoint `POST /api/projects/:id/phase` to update a project's phase
- [ ] Phase change records timestamp and adds entry to `phase_history` array
- [ ] All token/cost data is split by phase: tokens earned during "development" phase stay attributed to development cost even after phase changes to "operation"
- [ ] API endpoint `POST /api/projects/:id/tag` to update display_name and category
- [ ] API endpoint `GET /api/projects` returns all projects with current tags, phases, and aggregated costs split by phase
- [ ] Verify: Change a project phase via API, confirm cost split updates correctly on next parse cycle

### US-015: Token/Cost Dashboard Panel

**Description:** Render the per-project token and cost data with development vs. operation attribution.

**Acceptance Criteria:**
- [ ] **Project cost table**: Sortable columns â€” Project Name, Category, Phase (colored badge), Dev Tokens, Dev Cost ($), Ops Tokens, Ops Cost ($), Total Cost ($), Last Active
- [ ] **Cost over time chart**: Stacked area chart showing daily cost by project (configurable: 30/60/90 day window)
- [ ] **Dev vs Ops donut chart**: Total spend split between development and operation phases
- [ ] **Project deep-dive**: Click any project row to expand and show:
  - Daily token consumption bar chart (last 30 days)
  - Model usage breakdown (Opus/Sonnet/Haiku pie chart)
  - Session list: timestamp, duration estimate, token count, cost, model
  - Phase timeline visual (horizontal bar showing devâ†’opsâ†’maintenance transitions)
- [ ] **Category rollup row**: Grouped totals for each category (fund-edu, personal, etc.)
- [ ] **Running total ticker**: Always-visible "Today: $X.XX" counter at top of panel
- [ ] **Phase toggle**: Dropdown on each project row to change phase (triggers US-014 API)
- [ ] Responsive: Full table view when panel is wide, card view when panel is narrow/sidebar mode
- [ ] Verify: With real project data, table renders all projects; clicking a row shows deep-dive; phase change persists after page refresh

### US-016: Cost Report Export

**Description:** Export project cost data as CSV or JSON for external analysis or record-keeping.

**Acceptance Criteria:**
- [ ] "Export Report" button in Token/Cost panel header
- [ ] Date range picker: custom start/end dates, or preset (this week, this month, last 30 days, all time)
- [ ] Format options: CSV and JSON
- [ ] CSV columns: Date, Project, Category, Phase, Model, Input Tokens, Output Tokens, Cache Read Tokens, Cache Create Tokens, Total Tokens, Estimated Cost USD
- [ ] JSON format: Nested structure with project â†’ dates â†’ models â†’ token breakdown
- [ ] File saved to `D:\backups\dashboard-reports\cost-report-{date}.{csv|json}`
- [ ] Also copies to clipboard if file size <1MB
- [ ] Verify: Export CSV, open in Excel, totals match dashboard display

### US-011: Startup & Background Service

**Description:** Package the dashboard for easy startup and optional background operation.

**Acceptance Criteria:**
- [ ] `npm start` launches both the data collector and web server
- [ ] Auto-opens browser to `http://localhost:3847`
- [ ] `npm run collector` runs the PowerShell collector on a loop (configurable interval)
- [ ] `npm run install-service` creates a Windows Scheduled Task to run the collector every 30 seconds
- [ ] `npm run uninstall-service` removes the scheduled task
- [ ] System tray icon option (stretch goal) â€” minimize to tray, show status color
- [ ] Verify: `npm start` â†’ dashboard opens â†’ data populates within 30 seconds

### US-012: Configuration File

**Description:** User-configurable thresholds, refresh intervals, and feature toggles.

**Acceptance Criteria:**
- [ ] Config file at `%APPDATA%\cc-performance-monitor\config.json`
- [ ] Configurable: refresh interval (10/30/60s), all threshold values, OTEL port, dashboard port, dark/light theme, panels to show/hide
- [ ] Default config generated on first run with sane defaults from this PRD
- [ ] Config changes applied without restart (file watcher)
- [ ] Verify: Change a threshold in config.json, confirm dashboard reflects new threshold within one refresh cycle

---

## 8. Non-Goals (Explicit Exclusions)

- **No remote monitoring** â€” This dashboard monitors the local Dev Tower only. Cross-machine monitoring is a future feature.
- **No authentication** â€” It runs on localhost, accessed only from the local machine.
- **No database** â€” All data stored as JSON files. No PostgreSQL, SQLite, or any DB dependency.
- **No Docker dependency** â€” The dashboard itself does not run in Docker. It monitors Docker containers if they're running, but does not require Docker.
- **No GPU monitoring** â€” The RTX A2000 is for display output, not compute. GPU metrics are out of scope.
- **No automated remediation** â€” The dashboard suggests and provides commands, but does not auto-kill processes or restart services. Chris makes those decisions.
- **No mobile/remote access** â€” Not exposed outside localhost. Use Tailscale + RDP to view it remotely.
- **No email/Slack/notification alerts** â€” Visual dashboard only. Alerting is a future feature.

---

## 9. Technical Context

| Component | Detail |
|-----------|--------|
| **OS** | Windows 11 Pro |
| **CPU** | AMD Ryzen 9 9950X (16 cores / 32 threads) |
| **RAM** | 192GB DDR5-5600 (4Ã—48GB) |
| **Storage** | 2Ã— Samsung 990 Pro 2TB NVMe (C: OS, D: Data) |
| **GPU** | NVIDIA RTX A2000 12GB (display only) |
| **Monitors** | 4Ã— Dell SE3223Q 32" 4K |
| **Network** | Gigabit Ethernet via TP-Link BE9700 |
| **Node.js** | v20+ (already installed) |
| **Docker** | Docker Desktop (WSL2 backend, limited to 20GB/4 cores) |
| **Claude Code** | Latest CLI version |
| **Project location** | `D:\repos\personal\utilities\cc-performance-monitor` |
| **Data location** | `%APPDATA%\cc-performance-monitor\` |

---

## 10. Dependencies & Implementation Order

```
US-012 (Config)          â† No dependencies â€” do first
    â†“
US-001 (PS Collector)    â† Depends on config for thresholds
    â†“
US-002 (OTLP Receiver)   â† Independent of collector
US-003 (Log Parser)      â† Independent of collector
US-013 (Project Parser)  â† Independent of collector, reads Claude Code logs
    â†“
US-014 (Project Tagging) â† Depends on US-013 for project discovery
    â†“
US-004 (UI Layout)       â† Depends on data format from US-001
    â†“
US-005 (System Panel)    â† Depends on US-001, US-004
US-006 (Claude Panel)    â† Depends on US-001, US-004
US-007 (Network Panel)   â† Depends on US-001, US-004
US-008 (Disk Panel)      â† Depends on US-001, US-004
US-009 (Telemetry Panel) â† Depends on US-002 or US-003, US-004
US-015 (Cost Panel)      â† Depends on US-013, US-014, US-004
    â†“
US-010 (Actions Panel)   â† Depends on US-005 through US-009
US-016 (Cost Export)     â† Depends on US-015
    â†“
US-011 (Startup/Service) â† Depends on all above
```

**Recommended implementation waves:**

| Wave | Stories | Rationale |
|------|---------|-----------|
| Wave 1 | US-012, US-001 | Foundation: config + data collection |
| Wave 2 | US-004, US-005, US-006 | Core dashboard: layout + most critical panels |
| Wave 3 | US-007, US-008 | Secondary panels: network + disk |
| Wave 4 | US-002, US-003, US-009 | Telemetry integration (OTEL + log parsing) |
| Wave 5 | US-013, US-014, US-015, US-016 | Token/cost tracking: project parser, tagging, UI, export |
| Wave 6 | US-010, US-011 | Polish: diagnostic actions + packaging |

---

## 11. Execution Strategy

**Recommended Mode:** Claude Code Interactive (with subagent delegation for UI components)

**Rationale:** This project involves UI design decisions, PowerShell system integration that needs live testing, and cross-concern coordination (collector â†” server â†” UI) that benefits from human review at each wave. Pure autonomous execution risks building the wrong UI or missing Windows-specific quirks.

**Execution Plan:**
- **Wave 1 (US-012, US-001):** Interactive â€” needs live testing on the Dev Tower to verify PowerShell commands work
- **Wave 2 (US-004-006):** Interactive with subagent for CSS/HTML generation â€” layout decisions need human review
- **Wave 3 (US-007-008):** Interactive â€” API integration and disk monitoring need verification
- **Wave 4 (US-002-003, US-009):** Could use subagent for OTLP protocol parsing (well-documented standard)
- **Wave 5 (US-010-011):** Interactive â€” packaging and service installation need testing

**Human Checkpoints:**
- After Wave 1: Verify collector runs and produces valid JSON on the actual Dev Tower
- After Wave 2: Review dashboard layout and confirm it works in "sidebar mode" (400px wide)
- After Wave 4: Verify OTEL data flows from Claude Code into the dashboard
- After Wave 5: Full integration test â€” run for 4+ hours during normal workload

---

## 12. Performance Budget

The dashboard must stay within these limits to avoid contributing to the problem:

| Component | CPU | RAM | Disk I/O |
|-----------|-----|-----|----------|
| PowerShell collector (per run) | <2% for <5s | <100MB peak, 0 steady | <1MB write |
| Express web server | <0.5% steady | <80MB | Negligible |
| OTLP receiver | <0.5% steady | <50MB | <1MB/hr |
| Browser tab (dashboard) | <1% steady | <150MB | Negligible |
| **Total** | **<2% steady, <4% during collection** | **<300MB steady** | **<2MB/hr** |

**For comparison:** A single Claude Code instance uses 8-30GB RAM and variable CPU. The dashboard should be invisible by comparison.

---

## 13. Open Questions

1. **Electron vs browser tab?** Electron gives a dedicated window with "always on top" capability but adds ~150MB RAM. A browser tab is lighter but competes with existing tab count. **Recommendation: Start with browser tab, add Electron as optional later.**

2. **CPU temperature access on Windows?** WMI temperature data is unreliable on AMD Ryzen. HWiNFO has a shared memory interface, but reading it requires a third-party library. **Recommendation: Make temp monitoring optional, with a note to install HWiNFO if desired.**

3. **Claude Code process grouping?** A single Claude Code session may spawn multiple `node.exe` processes. Grouping them correctly requires inspecting the process tree. **Recommendation: Use `Get-CimInstance Win32_Process` to get parent process IDs and group by parent.**

4. **Anthropic status page API?** status.anthropic.com provides an RSS feed and possibly a JSON API. Need to verify the exact endpoint and format. **Recommendation: Check during US-007 implementation.**

---

## 14. Verification Strategy

| Story | Verification Method |
|-------|-------------------|
| US-001 | Run collector, parse JSON output, verify all metric fields present |
| US-002 | Enable OTEL on Claude Code, make a request, verify telemetry.jsonl has entry |
| US-003 | Verify log parser outputs match ccusage for same time period |
| US-004 | Open http://localhost:3847, all 7 panels render, WebSocket connects |
| US-005 | Real system metrics display, colors match thresholds, sparklines render |
| US-006 | Launch 3 Claude Code instances, all 3 appear with correct RAM |
| US-007 | Disconnect network â†’ dashboard shows red; reconnect â†’ green |
| US-008 | Drive data matches Get-Volume output; copy large file â†’ latency spikes |
| US-009 | OTEL token counts match Claude Code's /usage output |
| US-010 | Simulate threshold breach â†’ correct action card appears â†’ copy command works |
| US-011 | `npm start` â†’ dashboard opens â†’ data within 30s; scheduled task persists reboot |
| US-012 | Change config value â†’ dashboard reflects change within one refresh cycle |
| US-013 | Parser output matches `npx ccusage daily --instances --json` for same period |
| US-014 | Change project phase via API â†’ cost split correctly between dev/ops on next parse |
| US-015 | All projects render in table; deep-dive shows charts; phase change persists reload |
| US-016 | Export CSV, open in Excel, totals match dashboard; JSON validates against schema |

---

## 15. Future Enhancements (Out of Scope for v1)

- **Multi-machine support:** Monitor XPS 8940 and Optiplex servers via Tailscale
- **Alert notifications:** Slack/email when thresholds are breached for >5 minutes
- **Historical analytics:** Weekly/monthly reports on system health trends
- **Electron app with system tray:** Dedicated window with minimize-to-tray
- **Remote machine integration:** View Optiplex Docker stats, Hostinger VPS health
- **Claude Code session recording:** Capture and replay slow sessions for analysis
- **Integration with n8n:** Trigger n8n workflows on specific alert conditions

---

*PRD version 1.0 â€” February 6, 2026 â€” For Dev Tower Diagnostic Dashboard*

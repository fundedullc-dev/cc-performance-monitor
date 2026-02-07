# collector.ps1 — Collects system metrics and outputs a single JSON object to stdout.
# Designed for PowerShell 5.1+ on Windows. No other output besides the JSON object.

try {
    # ---- Timestamp ----
    $ts = (Get-Date).ToUniversalTime().ToString("o")

    # ---- CPU ----
    $cpuInstances = Get-CimInstance Win32_Processor
    $cpuPercent = ($cpuInstances | Measure-Object -Property LoadPercentage -Average).Average
    if ($null -eq $cpuPercent) { $cpuPercent = 0 }

    # ---- RAM ----
    $os = Get-CimInstance Win32_OperatingSystem
    $totalMb = [math]::Round($os.TotalVisibleMemorySize / 1024, 0)
    $freeMb  = [math]::Round($os.FreePhysicalMemory / 1024, 0)
    $usedMb  = $totalMb - $freeMb
    $ramPercent = if ($totalMb -gt 0) { [math]::Round(($usedMb / $totalMb) * 100, 1) } else { 0 }

    # ---- Disks ----
    $diskInstances = Get-CimInstance Win32_LogicalDisk -Filter "DriveType=3"
    $disks = @()
    foreach ($d in $diskInstances) {
        $totalGb = [math]::Round($d.Size / 1GB, 1)
        $freeGb  = [math]::Round($d.FreeSpace / 1GB, 1)
        $usedPct = if ($d.Size -gt 0) { [math]::Round((($d.Size - $d.FreeSpace) / $d.Size) * 100, 1) } else { 0 }
        $disks += @{
            letter      = $d.DeviceID.TrimEnd(':')
            totalGb     = $totalGb
            freeGb      = $freeGb
            usedPercent = $usedPct
        }
    }

    # ---- Processes ----
    $targetNames = @("node", "claude", "Code")
    $procs = @()
    foreach ($name in $targetNames) {
        try {
            $found = Get-Process -Name $name -ErrorAction SilentlyContinue
            if ($found) {
                foreach ($p in $found) {
                    $memMb = [math]::Round($p.WorkingSet64 / 1MB, 1)
                    $cpuSec = 0
                    if ($p.TotalProcessorTime) {
                        $cpuSec = [math]::Round($p.TotalProcessorTime.TotalSeconds, 1)
                    }
                    $procs += @{
                        pid    = $p.Id
                        name   = $p.ProcessName
                        memMb  = $memMb
                        cpuSec = $cpuSec
                    }
                }
            }
        } catch {
            # Access denied for some processes — skip silently
        }
    }
    # Sort by working set descending, take top 20
    $procs = $procs | Sort-Object { $_.memMb } -Descending | Select-Object -First 20

    # ---- Network (API latency) ----
    $apiLatencyMs = -1
    $apiReachable = $false
    $networkError = $null
    try {
        $sw = [System.Diagnostics.Stopwatch]::StartNew()
        $null = Invoke-WebRequest -Uri "https://api.anthropic.com/v1/messages" -Method HEAD -TimeoutSec 5 -UseBasicParsing
        $sw.Stop()
        $apiLatencyMs = [math]::Round($sw.Elapsed.TotalMilliseconds, 0)
        $apiReachable = $true
    } catch {
        $sw.Stop()
        $networkError = $_.Exception.Message
        # Check if we got an HTTP response (e.g. 401/405) — that still means reachable
        if ($_.Exception.Response) {
            $apiLatencyMs = [math]::Round($sw.Elapsed.TotalMilliseconds, 0)
            $apiReachable = $true
            $networkError = $null
        }
    }

    # ---- Defender ----
    $realtimeEnabled = $null
    try {
        $mpPref = Get-MpPreference -ErrorAction Stop
        # DisableRealtimeMonitoring: $true means disabled, so invert
        $realtimeEnabled = -not $mpPref.DisableRealtimeMonitoring
    } catch {
        # No admin privileges or command not available — leave as null
    }

    # ---- Assemble output ----
    $result = @{
        ts        = $ts
        cpu       = @{ percent = [math]::Round($cpuPercent, 1) }
        ram       = @{
            totalMb = $totalMb
            usedMb  = $usedMb
            freeMb  = $freeMb
            percent = $ramPercent
        }
        disks     = $disks
        processes = $procs
        network   = @{
            apiLatencyMs = $apiLatencyMs
            apiReachable = $apiReachable
            error        = $networkError
        }
        defender  = @{
            realtimeEnabled = $realtimeEnabled
        }
    }

    ConvertTo-Json $result -Compress -Depth 4

} catch {
    # Top-level error handler — output structured error JSON
    $errorResult = @{ error = $_.Exception.Message }
    ConvertTo-Json $errorResult -Compress -Depth 2
}

/**
 * Default configuration values for cc-performance-monitor.
 *
 * These serve as the baseline when no user config.json exists,
 * and as the fallback for any keys the user does not override.
 */

export const DEFAULTS = {
  collector: {
    intervalMs: 5000, // How often to run PowerShell collector
    historyMaxBytes: 50 * 1024 * 1024, // 50MB history rotation
  },
  server: {
    dashboardPort: 3847,
    otlpPort: 4318,
  },
  thresholds: {
    cpu: { warn: 60, crit: 85 },
    ram: { warn: 75, crit: 90 }, // percentage
    disk: { warn: 80, crit: 95 }, // percentage
    apiLatency: { warn: 2000, crit: 5000 }, // ms
    processMemMb: { warn: 2048, crit: 4096 },
  },
  parser: {
    scanIntervalMs: 30000, // How often to re-scan Claude logs
  },
};

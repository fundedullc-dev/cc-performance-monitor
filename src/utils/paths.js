import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const APP_NAME = 'cc-performance-monitor';

/**
 * Returns the APPDATA-based data directory for this application.
 * On Windows this resolves to %APPDATA%\cc-performance-monitor\
 * Falls back to ~/.cc-performance-monitor if APPDATA is not set.
 */
export function getDataDir() {
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appData, APP_NAME);
}

/**
 * Ensures the standard subdirectories exist under the data directory.
 * Creates: metrics/, state/, telemetry/, logs/
 * Also creates the data directory itself if it does not exist.
 */
export function ensureDataDirs() {
  const dataDir = getDataDir();
  const subdirs = ['metrics', 'state', 'telemetry', 'logs'];

  for (const sub of subdirs) {
    fs.mkdirSync(path.join(dataDir, sub), { recursive: true });
  }

  return dataDir;
}

/**
 * Returns the path to Claude's project logs directory.
 * Resolves to ~/.claude/projects/ using the current user's home directory.
 */
export function getClaudeLogsDir() {
  return path.join(os.homedir(), '.claude', 'projects');
}

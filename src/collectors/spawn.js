/**
 * spawn.js — Spawns the PowerShell collector on a configurable interval,
 * parses the JSON output, and persists snapshots to disk.
 *
 * Exports:
 *   startCollector(config) — Starts periodic collection, returns { stop(), getLatest() }
 */

import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { getDataDir } from '../utils/paths.js';
import { appendLine, rotateIfNeeded } from '../utils/jsonl.js';
import { createLogger } from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const log = createLogger('collector');

/** Absolute path to the PowerShell collector script bundled alongside this module. */
const SCRIPT_PATH = path.join(__dirname, 'collector.ps1');

/**
 * Starts the system-metrics collector on a recurring interval.
 *
 * Each tick spawns `collector.ps1` via `powershell.exe`, parses the JSON
 * output, writes the latest snapshot to `metrics/current.json`, and appends
 * it to `metrics/history.jsonl`.
 *
 * @param {object} config - Merged application configuration.
 * @param {number} config.collector.intervalMs - Milliseconds between collections.
 * @param {number} [config.collector.historyMaxBytes] - Max history file size before rotation.
 * @returns {{ stop: () => void, getLatest: () => object|null }}
 */
export function startCollector(config) {
  const intervalMs = config.collector?.intervalMs ?? 5000;
  const historyMaxBytes = config.collector?.historyMaxBytes ?? 50 * 1024 * 1024;

  const dataDir = getDataDir();
  const metricsDir = path.join(dataDir, 'metrics');
  const currentPath = path.join(metricsDir, 'current.json');
  const historyPath = path.join(metricsDir, 'history.jsonl');

  // Ensure the metrics directory exists at startup
  fs.mkdirSync(metricsDir, { recursive: true });

  /** @type {object|null} Most recent successfully parsed snapshot. */
  let latest = null;

  /** @type {boolean} Guards against overlapping collections. */
  let running = false;

  /**
   * Executes a single collection cycle: spawn PowerShell, capture stdout,
   * parse JSON, and persist to disk. Errors are logged but never thrown.
   */
  function collect() {
    if (running) {
      log.debug('Previous collection still in progress, skipping tick');
      return;
    }

    running = true;

    const child = spawn('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy', 'Bypass',
      '-File', SCRIPT_PATH,
    ], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.on('error', (err) => {
      running = false;
      log.error('Failed to spawn powershell.exe', { error: err.message });
    });

    child.on('close', (code) => {
      running = false;

      if (code !== 0) {
        log.warn(`Collector exited with code ${code}`, {
          stderr: stderr.trim().slice(0, 500),
        });
      }

      const trimmed = stdout.trim();
      if (!trimmed) {
        log.warn('Collector produced no output');
        return;
      }

      let snapshot;
      try {
        snapshot = JSON.parse(trimmed);
      } catch (parseErr) {
        log.error('Failed to parse collector JSON', {
          error: parseErr.message,
          raw: trimmed.slice(0, 500),
        });
        return;
      }

      // If the PowerShell script itself reported an error, log it
      if (snapshot.error) {
        log.error('Collector script error', { error: snapshot.error });
        return;
      }

      latest = snapshot;

      // Persist latest snapshot
      try {
        fs.writeFileSync(currentPath, JSON.stringify(snapshot, null, 2), 'utf-8');
      } catch (writeErr) {
        log.error('Failed to write current.json', { error: writeErr.message });
      }

      // Append to history
      try {
        appendLine(historyPath, snapshot);
      } catch (appendErr) {
        log.error('Failed to append to history.jsonl', { error: appendErr.message });
      }

      // Rotate history if it has grown too large
      try {
        const rotated = rotateIfNeeded(historyPath, historyMaxBytes);
        if (rotated) {
          log.info('Rotated history.jsonl');
        }
      } catch (rotateErr) {
        log.error('Failed to rotate history.jsonl', { error: rotateErr.message });
      }

      log.debug('Collection complete', {
        cpu: snapshot.cpu?.percent,
        ram: snapshot.ram?.percent,
      });
    });
  }

  // Run the first collection immediately, then start the interval
  collect();
  const timer = setInterval(collect, intervalMs);

  // Unref so the interval alone does not keep the Node.js process alive
  timer.unref();

  log.info(`Collector started (interval: ${intervalMs}ms)`);

  return {
    /** Stops the collection interval. Any in-flight collection finishes naturally. */
    stop() {
      clearInterval(timer);
      log.info('Collector stopped');
    },

    /** Returns the most recent successfully parsed snapshot, or null if none yet. */
    getLatest() {
      return latest;
    },
  };
}

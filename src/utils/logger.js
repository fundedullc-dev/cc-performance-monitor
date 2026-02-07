import path from 'node:path';
import { getDataDir } from './paths.js';
import { appendLine } from './jsonl.js';

/**
 * Creates a structured logger that writes JSON lines to both
 * the console and a shared app.log file in the data directory.
 *
 * @param {string} name - Logger name, included in every log entry
 * @returns {{ info, warn, error, debug }} Logger methods
 */
export function createLogger(name) {
  const logFile = path.join(getDataDir(), 'logs', 'app.log');

  /**
   * Writes a structured log entry to the log file and console.
   * @param {'info'|'warn'|'error'|'debug'} level
   * @param {string} msg
   * @param {object} [extra] - Additional fields merged into the log entry
   */
  function write(level, msg, extra) {
    const entry = {
      ts: new Date().toISOString(),
      level,
      name,
      msg,
      ...extra,
    };

    // Write to log file
    try {
      appendLine(logFile, entry);
    } catch (err) {
      // If file logging fails, still output to console
      console.error(`[logger] Failed to write to ${logFile}:`, err.message);
    }

    // Write to console with appropriate method
    const consoleFn = level === 'error' ? console.error
      : level === 'warn' ? console.warn
        : console.log;
    consoleFn(`[${entry.ts}] ${level.toUpperCase()} (${name}) ${msg}`);
  }

  return {
    info(msg, extra) {
      write('info', msg, extra);
    },

    warn(msg, extra) {
      write('warn', msg, extra);
    },

    error(msg, extra) {
      write('error', msg, extra);
    },

    debug(msg, extra) {
      if (!process.env.DEBUG) return;
      write('debug', msg, extra);
    },
  };
}

/**
 * Incremental parser for Claude Code JSONL session logs.
 *
 * Scans ~/.claude/projects/{PROJECT_KEY}/{SESSION_ID}.jsonl files,
 * extracts assistant message entries, deduplicates streaming chunks
 * by message.id (keeping the chunk with the highest output_tokens),
 * and produces per-project cost/token summaries.
 *
 * Maintains byte-offset cursors so only new data is read on each scan.
 */

import fs from 'node:fs';
import path from 'node:path';
import { getClaudeLogsDir, getDataDir } from '../utils/paths.js';
import { readLines } from '../utils/jsonl.js';
import { createLogger } from '../utils/logger.js';
import { calculateCost, normalizeModel } from './cost-engine.js';

const log = createLogger('session-parser');

/** Path to the file that persists per-file byte offsets between scans. */
function getCursorsPath() {
  return path.join(getDataDir(), 'state', 'parse-cursors.json');
}

/**
 * Loads the byte-offset cursor map from disk.
 * Returns an empty object on first run or if the file is unreadable.
 *
 * @returns {Record<string, number>} Map of file path to byte offset.
 */
function loadCursors() {
  const cursorsPath = getCursorsPath();
  try {
    if (fs.existsSync(cursorsPath)) {
      const raw = fs.readFileSync(cursorsPath, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed;
      }
    }
  } catch (err) {
    log.warn('Failed to load parse cursors, starting fresh', { error: err.message });
  }
  return {};
}

/**
 * Persists the byte-offset cursor map to disk.
 * Creates the parent directory if it does not exist.
 *
 * @param {Record<string, number>} cursors
 */
function saveCursors(cursors) {
  const cursorsPath = getCursorsPath();
  const dir = path.dirname(cursorsPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(cursorsPath, JSON.stringify(cursors, null, 2), 'utf-8');
}

/**
 * Extracts deduplicated assistant messages from an array of parsed JSONL entries.
 *
 * Claude Code emits multiple streaming chunks for the same message.id.
 * We group by message.id and keep only the entry with the highest
 * output_tokens value, which represents the final/most complete chunk.
 *
 * @param {object[]} entries - Parsed JSONL lines from a session file.
 * @returns {object[]} Deduplicated assistant entries with usage data.
 */
function deduplicateAssistantEntries(entries) {
  /** @type {Map<string, object>} */
  const byId = new Map();

  for (const entry of entries) {
    // Only process assistant-type entries with valid structure
    if (entry.type !== 'assistant') continue;
    const msg = entry.message;
    if (!msg || !msg.id || !msg.usage) continue;

    const existing = byId.get(msg.id);
    if (!existing || (msg.usage.output_tokens ?? 0) > (existing.message.usage.output_tokens ?? 0)) {
      byId.set(msg.id, entry);
    }
  }

  return Array.from(byId.values());
}

/**
 * Creates a fresh empty model bucket for accumulating token counts.
 * @returns {{ inputTokens: number, outputTokens: number, cacheWriteTokens: number, cacheReadTokens: number, cost: number, messages: number }}
 */
function emptyModelBucket() {
  return {
    inputTokens: 0,
    outputTokens: 0,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    cost: 0,
    messages: 0,
  };
}

/**
 * Creates a fresh empty project summary.
 * @returns {{ sessions: number, totalInputTokens: number, totalOutputTokens: number, totalCacheWriteTokens: number, totalCacheReadTokens: number, totalCost: number, byModel: Record<string, ReturnType<typeof emptyModelBucket>>, lastActivity: string|null }}
 */
function emptyProjectSummary() {
  return {
    sessions: 0,
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalCacheWriteTokens: 0,
    totalCacheReadTokens: 0,
    totalCost: 0,
    byModel: {},
    lastActivity: null,
  };
}

/**
 * Scans all Claude Code project session logs and produces a summary
 * of costs and token usage per project and model.
 *
 * Uses byte-offset cursors to incrementally read only new data since
 * the last scan. Cursors are persisted to disk after a successful scan.
 *
 * @returns {Promise<{
 *   projects: Record<string, ReturnType<typeof emptyProjectSummary>>,
 *   totals: { inputTokens: number, outputTokens: number, cacheWriteTokens: number, cacheReadTokens: number, cost: number, messages: number },
 *   scannedAt: string
 * }>}
 */
export async function scanProjects() {
  const logsDir = getClaudeLogsDir();
  const cursors = loadCursors();

  /** @type {Record<string, ReturnType<typeof emptyProjectSummary>>} */
  const projects = {};
  const totals = {
    inputTokens: 0,
    outputTokens: 0,
    cacheWriteTokens: 0,
    cacheReadTokens: 0,
    cost: 0,
    messages: 0,
  };

  // Verify the logs directory exists
  let projectDirs;
  try {
    const dirEntries = await fs.promises.readdir(logsDir, { withFileTypes: true });
    projectDirs = dirEntries.filter((d) => d.isDirectory());
  } catch (err) {
    log.warn('Claude logs directory not accessible', { path: logsDir, error: err.message });
    return { projects, totals, scannedAt: new Date().toISOString() };
  }

  for (const projectDir of projectDirs) {
    const projectKey = projectDir.name;
    const projectPath = path.join(logsDir, projectKey);

    // List all .jsonl session files in this project
    let sessionFiles;
    try {
      const files = await fs.promises.readdir(projectPath);
      sessionFiles = files.filter((f) => f.endsWith('.jsonl'));
    } catch (err) {
      log.warn('Could not read project directory', { project: projectKey, error: err.message });
      continue;
    }

    if (sessionFiles.length === 0) continue;

    // Lazily initialize the project summary
    if (!projects[projectKey]) {
      projects[projectKey] = emptyProjectSummary();
    }
    const summary = projects[projectKey];
    summary.sessions = sessionFiles.length;

    for (const sessionFile of sessionFiles) {
      const filePath = path.join(projectPath, sessionFile);
      const prevOffset = cursors[filePath] ?? 0;

      // Read new lines from the stored byte offset
      let result;
      try {
        result = readLines(filePath, prevOffset);
      } catch (err) {
        log.warn('Failed to read session file', { file: filePath, error: err.message });
        continue;
      }

      const { lines, newOffset } = result;

      // Update cursor even if no assistant entries were found,
      // so we do not re-read the same non-assistant lines.
      cursors[filePath] = newOffset;

      if (lines.length === 0) continue;

      // Extract and deduplicate assistant entries
      const assistantEntries = deduplicateAssistantEntries(lines);

      for (const entry of assistantEntries) {
        const msg = entry.message;
        const usage = msg.usage;
        const model = normalizeModel(msg.model || 'unknown');

        const inputTokens = usage.input_tokens ?? 0;
        const outputTokens = usage.output_tokens ?? 0;
        const cacheWriteTokens = usage.cache_creation_input_tokens ?? 0;
        const cacheReadTokens = usage.cache_read_input_tokens ?? 0;

        // Calculate cost for this message
        const costResult = calculateCost(usage, msg.model || 'unknown');

        // Accumulate into project totals
        summary.totalInputTokens += inputTokens;
        summary.totalOutputTokens += outputTokens;
        summary.totalCacheWriteTokens += cacheWriteTokens;
        summary.totalCacheReadTokens += cacheReadTokens;
        summary.totalCost += costResult.totalCost;

        // Accumulate by model
        if (!summary.byModel[model]) {
          summary.byModel[model] = emptyModelBucket();
        }
        const bucket = summary.byModel[model];
        bucket.inputTokens += inputTokens;
        bucket.outputTokens += outputTokens;
        bucket.cacheWriteTokens += cacheWriteTokens;
        bucket.cacheReadTokens += cacheReadTokens;
        bucket.cost += costResult.totalCost;
        bucket.messages += 1;

        // Accumulate into global totals
        totals.inputTokens += inputTokens;
        totals.outputTokens += outputTokens;
        totals.cacheWriteTokens += cacheWriteTokens;
        totals.cacheReadTokens += cacheReadTokens;
        totals.cost += costResult.totalCost;
        totals.messages += 1;

        // Track last activity timestamp
        if (entry.timestamp) {
          if (!summary.lastActivity || entry.timestamp > summary.lastActivity) {
            summary.lastActivity = entry.timestamp;
          }
        }
      }
    }
  }

  // Persist updated cursors after a successful scan
  try {
    saveCursors(cursors);
  } catch (err) {
    log.error('Failed to save parse cursors', { error: err.message });
  }

  const result = {
    projects,
    totals,
    scannedAt: new Date().toISOString(),
  };

  log.info('Scan complete', {
    projectCount: Object.keys(projects).length,
    totalMessages: totals.messages,
    totalCost: totals.cost.toFixed(4),
  });

  return result;
}

/**
 * Starts a periodic scanner that re-scans Claude Code session logs
 * at the configured interval.
 *
 * @param {{ parser: { scanIntervalMs: number } }} config
 *   Application configuration; uses config.parser.scanIntervalMs for the
 *   polling interval.
 * @returns {{ stop: () => void, getLatest: () => object|null }}
 *   stop() — clears the interval timer.
 *   getLatest() — returns the most recent scan result, or null if
 *   no scan has completed yet.
 */
export function startParser(config) {
  const intervalMs = config.parser.scanIntervalMs;
  let latest = null;
  let scanning = false;
  let timer = null;

  async function runScan() {
    // Guard against overlapping scans if a previous one is still running
    if (scanning) {
      log.debug('Skipping scan, previous scan still in progress');
      return;
    }
    scanning = true;
    try {
      latest = await scanProjects();
    } catch (err) {
      log.error('Scan failed', { error: err.message });
    } finally {
      scanning = false;
    }
  }

  // Run an initial scan immediately, then schedule periodic scans
  runScan();
  timer = setInterval(runScan, intervalMs);

  log.info('Parser started', { intervalMs });

  return {
    /** Stops the periodic scanner. */
    stop() {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
        log.info('Parser stopped');
      }
    },

    /**
     * Returns the most recent scan result.
     * @returns {object|null} The latest summary or null if no scan has completed.
     */
    getLatest() {
      return latest;
    },
  };
}

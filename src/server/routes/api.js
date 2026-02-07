/**
 * REST API router for the cc-performance-monitor dashboard.
 *
 * Provides endpoints for reading current/historical metrics, project
 * cost summaries, configuration management, process control, and
 * data export.
 *
 * @module server/routes/api
 */

import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getConfig } from '../../config/manager.js';
import { getDataDir } from '../../utils/paths.js';
import { readLines } from '../../utils/jsonl.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('api');

/**
 * Creates the API router with injected runtime dependencies.
 *
 * @param {{ collector: { getLatest: Function }, parser: { getLatest: Function }, config: object }} deps
 *   - collector: object returned by startCollector
 *   - parser: object returned by startParser
 *   - config: merged application configuration
 * @returns {import('express').Router}
 */
export function createApiRouter(deps) {
  const { collector, parser } = deps;
  const router = Router();

  /**
   * GET /api/metrics
   * Returns the most recent system metrics snapshot.
   * 404 if no metrics have been collected yet.
   */
  router.get('/metrics', (_req, res) => {
    const latest = collector.getLatest();
    if (!latest) {
      return res.status(404).json({ error: 'No metrics available yet' });
    }
    res.json(latest);
  });

  /**
   * GET /api/metrics/history?minutes=60
   * Returns historical metrics within the specified time window.
   * Defaults to the last 60 minutes if no query param is provided.
   */
  router.get('/metrics/history', (_req, res) => {
    const minutes = parseInt(_req.query.minutes, 10) || 60;
    const cutoff = Date.now() - minutes * 60 * 1000;

    const historyPath = path.join(getDataDir(), 'metrics', 'history.jsonl');
    try {
      const { lines } = readLines(historyPath, 0);
      const filtered = lines.filter((entry) => {
        // Support both .ts and .collectedAt timestamp fields
        const ts = entry.ts || entry.collectedAt;
        if (!ts) return false;
        return new Date(ts).getTime() >= cutoff;
      });
      res.json(filtered);
    } catch (err) {
      log.error('Failed to read metrics history', { error: err.message });
      res.status(500).json({ error: 'Failed to read metrics history' });
    }
  });

  /**
   * GET /api/projects
   * Returns the most recent project cost/token scan result.
   * 404 if no scan has completed yet.
   */
  router.get('/projects', (_req, res) => {
    const latest = parser.getLatest();
    if (!latest) {
      return res.status(404).json({ error: 'No project data available yet' });
    }
    res.json(latest);
  });

  /**
   * GET /api/config
   * Returns the current merged configuration.
   */
  router.get('/config', (_req, res) => {
    res.json(getConfig());
  });

  /**
   * POST /api/config
   * Writes the request body as config.json in the data directory.
   * The chokidar watcher in config/manager.js will detect the change
   * and automatically reload the merged config.
   */
  router.post('/config', (req, res) => {
    const configPath = path.join(getDataDir(), 'config.json');
    try {
      const newConfig = req.body;
      fs.writeFileSync(configPath, JSON.stringify(newConfig, null, 2), 'utf-8');
      log.info('Config updated via API');
      res.json(newConfig);
    } catch (err) {
      log.error('Failed to write config', { error: err.message });
      res.status(500).json({ error: 'Failed to write config' });
    }
  });

  /**
   * POST /api/actions/kill-process
   * Sends SIGTERM to the specified PID.
   * Body: { pid: number }
   */
  router.post('/actions/kill-process', (req, res) => {
    const { pid } = req.body;

    if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) {
      return res.status(400).json({ error: 'Invalid pid: must be a positive integer' });
    }

    try {
      process.kill(pid);
      log.info('Process killed via API', { pid });
      res.json({ success: true, pid });
    } catch (err) {
      log.error('Failed to kill process', { pid, error: err.message });
      res.status(500).json({ error: err.message, pid });
    }
  });

  /**
   * GET /api/export
   * Bundles current metrics, projects, and config into a single JSON
   * download with a Content-Disposition header.
   */
  router.get('/export', (_req, res) => {
    const bundle = {
      metrics: collector.getLatest(),
      projects: parser.getLatest(),
      config: getConfig(),
      exportedAt: new Date().toISOString(),
    };

    const filename = `cc-perf-export-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Type', 'application/json');
    res.json(bundle);
  });

  return router;
}

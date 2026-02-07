/**
 * OTLP (OpenTelemetry Protocol) trace receiver.
 *
 * Runs as a standalone Express app on a separate port, accepting
 * trace data via POST /v1/traces and persisting it to a JSONL file
 * for later analysis.
 *
 * @module server/routes/otlp
 */

import express from 'express';
import path from 'node:path';
import { getDataDir } from '../../utils/paths.js';
import { appendLine } from '../../utils/jsonl.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('otlp');

/**
 * Creates a standalone Express app that acts as an OTLP trace receiver.
 *
 * @returns {import('express').Express} Express app configured to receive traces.
 */
export function createOtlpApp() {
  const app = express();
  app.use(express.json());

  const telemetryPath = path.join(getDataDir(), 'telemetry', 'telemetry.jsonl');

  /**
   * POST /v1/traces
   * Accepts OTLP JSON trace data and appends it to telemetry.jsonl.
   * Returns 200 with an empty object on success, matching the OTLP spec.
   */
  app.post('/v1/traces', (req, res) => {
    try {
      const body = req.body;

      // Count resource spans for logging
      const resourceSpans = body?.resourceSpans;
      const spanCount = Array.isArray(resourceSpans)
        ? resourceSpans.reduce((acc, rs) => {
          const scopeSpans = rs?.scopeSpans;
          if (!Array.isArray(scopeSpans)) return acc;
          return acc + scopeSpans.reduce((inner, ss) => {
            return inner + (Array.isArray(ss?.spans) ? ss.spans.length : 0);
          }, 0);
        }, 0)
        : 0;

      appendLine(telemetryPath, {
        receivedAt: new Date().toISOString(),
        ...body,
      });

      log.info('Traces received', { spanCount });
      res.status(200).json({});
    } catch (err) {
      log.error('Failed to process trace data', { error: err.message });
      res.status(500).json({ error: 'Failed to process trace data' });
    }
  });

  return app;
}

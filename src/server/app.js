/**
 * Express 5 application factory for the cc-performance-monitor dashboard.
 *
 * Creates and configures the Express app with JSON parsing, static file
 * serving from src/public/, and API routes mounted at /api.
 *
 * @module server/app
 */

import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiRouter } from './routes/api.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Creates a configured Express application.
 *
 * @param {{ collector: { stop: Function, getLatest: Function }, parser: { stop: Function, getLatest: Function }, config: object }} deps
 *   Runtime dependencies injected from the entry point.
 *   - collector: object returned by startCollector (stop/getLatest)
 *   - parser: object returned by startParser (stop/getLatest)
 *   - config: merged application configuration
 * @returns {import('express').Express} Configured Express app (not yet listening).
 */
export function createApp(deps) {
  const app = express();
  app.use(express.json());

  // Serve static files (dashboard HTML/CSS/JS) from src/public/
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // Mount API routes at /api
  app.use('/api', createApiRouter(deps));

  return app;
}

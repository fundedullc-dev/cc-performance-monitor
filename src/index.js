/**
 * Entry point for cc-performance-monitor.
 *
 * Wires together configuration, collectors, parsers, the HTTP/WebSocket
 * dashboard server, and the OTLP trace receiver. Handles graceful shutdown
 * on SIGINT/SIGTERM.
 *
 * @module index
 */

import http from 'node:http';
import { ensureDataDirs } from './utils/paths.js';
import { loadConfig } from './config/manager.js';
import { createLogger } from './utils/logger.js';
import { startCollector } from './collectors/spawn.js';
import { startParser } from './parsers/session-parser.js';
import { createApp } from './server/app.js';
import { createWebSocketServer } from './server/websocket.js';
import { createOtlpApp } from './server/routes/otlp.js';

const log = createLogger('main');

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------

// 1. Ensure data directories exist
ensureDataDirs();

// 2. Load and merge configuration
const config = loadConfig();

// 3. Start the system metrics collector
const collector = startCollector(config);

// 4. Start the session log parser
const parser = startParser(config);

// 5. Create the Express dashboard app
const app = createApp({ collector, parser, config });

// 6. Create HTTP server wrapping Express (needed for WebSocket upgrade)
const server = http.createServer(app);

// 7. Attach WebSocket server for real-time updates
const wss = createWebSocketServer(server);

// ---------------------------------------------------------------------------
// Broadcast intervals
// ---------------------------------------------------------------------------

// Broadcast collector metrics at the collection interval
const metricsBroadcastTimer = setInterval(() => {
  const data = collector.getLatest();
  if (data) {
    wss.broadcast('metrics', data);
  }
}, config.collector.intervalMs);
metricsBroadcastTimer.unref();

// Broadcast parser results at the scan interval
const projectsBroadcastTimer = setInterval(() => {
  const data = parser.getLatest();
  if (data) {
    wss.broadcast('projects', data);
  }
}, config.parser.scanIntervalMs);
projectsBroadcastTimer.unref();

// Broadcast config/thresholds once on startup (after a short delay
// so clients have time to connect)
const startupBroadcastTimer = setTimeout(() => {
  wss.broadcast('config', config);
}, 1000);
startupBroadcastTimer.unref();

// ---------------------------------------------------------------------------
// Start servers
// ---------------------------------------------------------------------------

// 9. Start dashboard HTTP + WebSocket server
server.listen(config.server.dashboardPort, () => {
  log.info(`Dashboard server listening on http://localhost:${config.server.dashboardPort}`);
});

// 10. Start OTLP trace receiver on separate port
const otlpApp = createOtlpApp();
const otlpServer = otlpApp.listen(config.server.otlpPort, () => {
  log.info(`OTLP receiver listening on http://localhost:${config.server.otlpPort}`);
});

// ---------------------------------------------------------------------------
// Open browser
// ---------------------------------------------------------------------------

// 11. Attempt to open the dashboard in the default browser
(async () => {
  try {
    const open = (await import('open')).default;
    await open(`http://localhost:${config.server.dashboardPort}`);
  } catch {
    // Non-critical -- user can navigate manually
    log.info(`Open http://localhost:${config.server.dashboardPort} in your browser`);
  }
})();

// ---------------------------------------------------------------------------
// Startup summary
// ---------------------------------------------------------------------------

log.info('cc-performance-monitor started', {
  dashboardPort: config.server.dashboardPort,
  otlpPort: config.server.otlpPort,
  collectorIntervalMs: config.collector.intervalMs,
  parserIntervalMs: config.parser.scanIntervalMs,
});

// ---------------------------------------------------------------------------
// Graceful shutdown
// ---------------------------------------------------------------------------

let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  log.info(`Received ${signal}, shutting down...`);

  // Stop broadcast timers
  clearInterval(metricsBroadcastTimer);
  clearInterval(projectsBroadcastTimer);
  clearTimeout(startupBroadcastTimer);

  // Stop data collection
  collector.stop();
  parser.stop();

  // Close servers
  server.close(() => {
    log.info('Dashboard server closed');
  });

  otlpServer.close(() => {
    log.info('OTLP server closed');
  });

  // Force exit after a timeout if servers don't close cleanly
  const forceExitTimer = setTimeout(() => {
    log.warn('Forcing exit after timeout');
    process.exit(1);
  }, 5000);
  forceExitTimer.unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

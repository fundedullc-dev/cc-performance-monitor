// app.js -- Frontend entry point for CC Performance Monitor
// Browser ES module, no Node.js dependencies
//
// This file initializes the WebSocket connection, state store, UI chrome,
// and dynamically imports panel modules (created separately in Wave 5).

import { createWsClient } from './ws-client.js';
import { createStore } from './state-store.js';

const store = createStore();

// Determine WebSocket URL from current page location
const wsProtocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
const wsUrl = `${wsProtocol}//${location.host}`;
const ws = createWsClient(wsUrl);

// Wire WebSocket messages into the store
ws.on('metrics', (data) => store.update('metrics', data));
ws.on('projects', (data) => store.update('projects', data));
ws.on('config', (data) => store.update('config', data));

// -- Connection status indicator --
const statusEl = document.getElementById('connection-status');
const overlay = document.getElementById('disconnect-overlay');

ws.onStatus((status) => {
  if (statusEl) {
    statusEl.textContent = status === 'connected' ? 'Connected'
                         : status === 'connecting' ? 'Connecting...'
                         : 'Disconnected';

    const level = status === 'connected' ? 'ok'
                : status === 'connecting' ? 'warn'
                : 'crit';
    statusEl.className = `connection-status status-${level}`;
  }

  if (overlay) {
    overlay.hidden = status === 'connected';
  }
});

// -- Panel collapse / expand --
document.querySelectorAll('.panel-collapse-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const panel = btn.closest('.panel');
    panel.classList.toggle('collapsed');
    // Arrow indicator: up when expanded, down when collapsed
    btn.textContent = panel.classList.contains('collapsed') ? '\u25BC' : '\u25B2';
  });
});

// -- Layout toggle (grid vs sidebar) --
document.getElementById('layout-toggle')?.addEventListener('click', () => {
  document.body.classList.toggle('sidebar-mode');
});

// -- Dynamic panel initialization --
// Each panel module exports a create function: createXxxPanel(container, store)
// Panels are loaded dynamically so the app still boots if a panel file is missing.
async function initPanels() {
  const panelMap = [
    { id: 'panel-system-health',      module: './panels/system-health.js',      fn: 'createSystemHealthPanel' },
    { id: 'panel-claude-monitor',     module: './panels/claude-monitor.js',     fn: 'createClaudeMonitorPanel' },
    { id: 'panel-network-api',        module: './panels/network-api.js',        fn: 'createNetworkApiPanel' },
    { id: 'panel-disk-io',            module: './panels/disk-io.js',            fn: 'createDiskIoPanel' },
    { id: 'panel-otel-telemetry',     module: './panels/otel-telemetry.js',     fn: 'createOtelTelemetryPanel' },
    { id: 'panel-token-cost',         module: './panels/token-cost.js',         fn: 'createTokenCostPanel' },
    { id: 'panel-diagnostic-actions', module: './panels/diagnostic-actions.js', fn: 'createDiagnosticActionsPanel' },
  ];

  for (const { id, module, fn } of panelMap) {
    try {
      const container = document.querySelector(`#${id} .panel-body`);
      if (!container) {
        console.warn(`Panel container #${id} .panel-body not found, skipping`);
        continue;
      }
      const mod = await import(module);
      if (typeof mod[fn] !== 'function') {
        console.warn(`Panel module ${module} does not export ${fn}, skipping`);
        continue;
      }
      mod[fn](container, store);
    } catch (e) {
      // Panel file may not exist yet (Wave 5) -- log and continue
      console.warn(`Failed to load panel ${module}:`, e.message);
    }
  }
}

initPanels();

console.log('CC Performance Monitor initialized');

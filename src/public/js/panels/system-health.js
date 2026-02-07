// system-health.js -- Traffic-light tiles for CPU, RAM, Defender, API status
// with sparkline history for CPU% and RAM%

import { createSparkline } from '../chart-factory.js';
import { fmtPercent, fmtDuration, el, getStatus } from '../utils.js';

/**
 * Map a status string to the corresponding CSS color class.
 * @param {'ok'|'warn'|'crit'} status
 * @returns {string}
 */
function statusClass(status) {
  return `status-${status}`;
}

/**
 * Map a status string to the background dot CSS class.
 * @param {'ok'|'warn'|'crit'} status
 * @returns {string}
 */
function dotClass(status) {
  return `bg-${status}`;
}

/**
 * Determine Defender status level.
 * @param {boolean|null|undefined} realtimeEnabled
 * @returns {'ok'|'warn'|'crit'}
 */
function defenderStatus(realtimeEnabled) {
  if (realtimeEnabled === true) return 'ok';
  if (realtimeEnabled === null || realtimeEnabled === undefined) return 'warn';
  return 'crit';
}

/**
 * Determine Defender display text.
 * @param {boolean|null|undefined} realtimeEnabled
 * @returns {string}
 */
function defenderText(realtimeEnabled) {
  if (realtimeEnabled === true) return 'ON';
  if (realtimeEnabled === null || realtimeEnabled === undefined) return '??';
  return 'OFF';
}

/**
 * Determine API status level using latency and reachability.
 * @param {object} network - { apiLatencyMs, apiReachable }
 * @param {{ warn: number, crit: number }} threshold
 * @returns {'ok'|'warn'|'crit'}
 */
function apiStatus(network, threshold) {
  if (!network || !network.apiReachable) return 'crit';
  if (threshold && network.apiLatencyMs >= threshold.warn) return 'warn';
  return 'ok';
}

/**
 * Create a single status tile element with value, label, and dot.
 * Returns references for in-place updates.
 * @param {string} label
 * @returns {{ root: HTMLElement, valueEl: HTMLElement, dotEl: HTMLElement }}
 */
function createTile(label) {
  const dotEl = el('span', {
    className: 'bg-ok',
    style: 'display:inline-block;width:8px;height:8px;border-radius:50%;',
  });

  const valueEl = el('span', { className: 'tile-value status-ok', textContent: '--' });
  const labelEl = el('span', { className: 'tile-label', textContent: label });

  const root = el('div', { className: 'tile', style: 'min-width:90px;flex:1 1 90px;' }, [
    valueEl,
    labelEl,
    el('div', { className: 'mt-1', style: 'display:flex;align-items:center;gap:4px;' }, [
      dotEl,
    ]),
  ]);

  return { root, valueEl, dotEl };
}

/**
 * Create the System Health panel.
 * Renders 4 traffic-light tiles and 2 sparklines for CPU/RAM history.
 *
 * @param {HTMLElement} container - The .panel-body DOM element
 * @param {object} store - Application store with .on() and .get()
 */
export function createSystemHealthPanel(container, store) {
  // -- Build tile row --
  const cpuTile = createTile('CPU Usage');
  const ramTile = createTile('RAM Usage');
  const defTile = createTile('Defender');
  const apiTile = createTile('API Status');

  const tileRow = el(
    'div',
    { className: 'flex-row flex-wrap gap-sm', style: 'justify-content:center;' },
    [cpuTile.root, ramTile.root, defTile.root, apiTile.root]
  );

  // -- Build sparkline row --
  const cpuSparkLabel = el('span', { className: 'text-sm text-muted', textContent: 'CPU %' });
  const cpuSparkWrap = el('div', { className: 'sparkline-container' });
  const ramSparkLabel = el('span', { className: 'text-sm text-muted', textContent: 'RAM %' });
  const ramSparkWrap = el('div', { className: 'sparkline-container' });

  const sparkRow = el(
    'div',
    { className: 'flex-row mt-1', style: 'gap:0.75rem;' },
    [
      el('div', { style: 'flex:1;min-width:0;' }, [cpuSparkLabel, cpuSparkWrap]),
      el('div', { style: 'flex:1;min-width:0;' }, [ramSparkLabel, ramSparkWrap]),
    ]
  );

  container.appendChild(tileRow);
  container.appendChild(sparkRow);

  // Create sparkline chart instances after DOM attachment
  const cpuSpark = createSparkline(cpuSparkWrap, { color: '#4fc3f7' });
  const ramSpark = createSparkline(ramSparkWrap, { color: '#81c784' });

  /**
   * Apply a status to a tile's value and dot elements.
   * @param {{ valueEl: HTMLElement, dotEl: HTMLElement }} tile
   * @param {string} text
   * @param {'ok'|'warn'|'crit'} status
   */
  function applyTile(tile, text, status) {
    tile.valueEl.textContent = text;
    tile.valueEl.className = `tile-value ${statusClass(status)}`;
    tile.dotEl.className = dotClass(status);
  }

  /**
   * Handle incoming metrics and update all tile values and sparklines.
   */
  function onMetrics() {
    const metrics = store.get('metrics');
    const thresholds = store.get('thresholds') || {};
    if (!metrics) return;

    // CPU tile
    const cpuVal = metrics.cpu ? metrics.cpu.percent : null;
    const cpuSt = getStatus(cpuVal, thresholds.cpu);
    applyTile(cpuTile, fmtPercent(cpuVal), cpuSt);

    // RAM tile
    const ramVal = metrics.ram ? metrics.ram.percent : null;
    const ramSt = getStatus(ramVal, thresholds.ram);
    applyTile(ramTile, fmtPercent(ramVal), ramSt);

    // Defender tile
    const defEnabled = metrics.defender ? metrics.defender.realtimeEnabled : null;
    const defSt = defenderStatus(defEnabled);
    applyTile(defTile, defenderText(defEnabled), defSt);

    // API tile
    const net = metrics.network || {};
    const apiSt = apiStatus(net, thresholds.apiLatencyMs);
    const apiText = net.apiReachable ? fmtDuration(net.apiLatencyMs) : 'DOWN';
    applyTile(apiTile, apiText, apiSt);

    // Sparklines from history
    const history = store.get('metricsHistory') || [];
    if (history.length > 0) {
      const timestamps = history.map(h => Math.floor(h.ts / 1000));
      const cpuValues = history.map(h => (h.cpu ? h.cpu.percent : 0));
      const ramValues = history.map(h => (h.ram ? h.ram.percent : 0));
      cpuSpark.update(timestamps, cpuValues);
      ramSpark.update(timestamps, ramValues);
    }
  }

  store.on('metrics', onMetrics);

  // Render initial state if data already available
  onMetrics();
}

// network-api.js -- API latency chart with status badge and diagnostics
// Shows current API status, latency time series with threshold lines, and diagnostic text

import { createTimeSeries } from '../chart-factory.js';
import { fmtDuration, el } from '../utils.js';

/** Default threshold values used if store thresholds are not set. */
const DEFAULT_WARN_MS = 2000;
const DEFAULT_CRIT_MS = 5000;

/**
 * Determine the API status level from network data and thresholds.
 * @param {object} network - { apiLatencyMs, apiReachable, error }
 * @param {{ warn: number, crit: number }} threshold
 * @returns {'ok'|'warn'|'crit'}
 */
function getApiStatus(network, threshold) {
  if (!network || !network.apiReachable) return 'crit';
  const warn = threshold ? threshold.warn : DEFAULT_WARN_MS;
  if (network.apiLatencyMs >= warn) return 'warn';
  return 'ok';
}

/**
 * Build the badge text string for the current API state.
 * @param {object} network
 * @param {'ok'|'warn'|'crit'} status
 * @returns {string}
 */
function badgeText(network, status) {
  if (status === 'crit') return 'API Unreachable';
  if (status === 'warn') return `API Slow -- ${fmtDuration(network.apiLatencyMs)}`;
  return `API OK -- ${fmtDuration(network.apiLatencyMs)}`;
}

/**
 * Build diagnostic text for the current API state.
 * @param {object} network
 * @param {'ok'|'warn'|'crit'} status
 * @returns {string}
 */
function diagnosticText(network, status) {
  if (status === 'crit') {
    const errorInfo = network && network.error ? ` Error: ${network.error}` : '';
    return `Cannot reach api.anthropic.com. Check network connection or Anthropic status page.${errorInfo}`;
  }
  if (status === 'warn') {
    return `High latency detected. Possible Anthropic API slowdown or network congestion.`;
  }
  return `API responding normally. Current latency: ${fmtDuration(network.apiLatencyMs)}`;
}

/**
 * Create the Network & API panel.
 * Renders a status badge, latency time-series chart with threshold lines,
 * and diagnostic text.
 *
 * @param {HTMLElement} container - The .panel-body DOM element
 * @param {object} store - Application store with .on() and .get()
 */
export function createNetworkApiPanel(container, store) {
  // -- Status badge --
  const badgeEl = el('span', {
    className: 'badge badge-ok',
    textContent: 'API OK',
    style: 'font-size:0.85rem;padding:0.3rem 0.8rem;',
  });
  const badgeRow = el('div', { style: 'margin-bottom:0.35rem;' }, [badgeEl]);

  // -- Chart container --
  const chartWrap = el('div', { className: 'chart-container' });

  // -- Diagnostic text --
  const diagEl = el('div', {
    className: 'text-sm mt-2',
    style: 'color:#a0a0b0;line-height:1.6;',
    textContent: 'Waiting for data...',
  });

  container.appendChild(badgeRow);
  container.appendChild(chartWrap);
  container.appendChild(diagEl);

  // Create uPlot time series with threshold draw hooks
  const warnMs = DEFAULT_WARN_MS;
  const critMs = DEFAULT_CRIT_MS;

  /**
   * uPlot draw hook that renders horizontal dashed threshold lines.
   * @param {uPlot} u
   */
  function drawThresholds(u) {
    const ctx = u.ctx;
    const left = u.bbox.left;
    const width = u.bbox.width;

    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 1;

    // Warn line
    const thresholds = store.get('thresholds') || {};
    const apiThresh = thresholds.apiLatencyMs || {};
    const warnY = u.valToPos(apiThresh.warn || warnMs, 'y', true);
    const critY = u.valToPos(apiThresh.crit || critMs, 'y', true);

    // Only draw if within visible range
    if (warnY >= u.bbox.top && warnY <= u.bbox.top + u.bbox.height) {
      ctx.strokeStyle = '#ffa72680';
      ctx.beginPath();
      ctx.moveTo(left, warnY);
      ctx.lineTo(left + width, warnY);
      ctx.stroke();
    }

    if (critY >= u.bbox.top && critY <= u.bbox.top + u.bbox.height) {
      ctx.strokeStyle = '#ef535080';
      ctx.beginPath();
      ctx.moveTo(left, critY);
      ctx.lineTo(left + width, critY);
      ctx.stroke();
    }

    ctx.restore();
  }

  // Build the chart with a custom draw hook
  const UPlot = window.uPlot;
  const chartHeight = 120;
  const cfg = {
    width: chartWrap.clientWidth || 400,
    height: chartHeight,
    cursor: { show: true, drag: { x: false, y: false } },
    legend: { show: false },
    scales: {
      x: { time: true },
      y: { auto: true, range: (u, min, max) => [0, Math.max(max, critMs * 1.2)] },
    },
    axes: [
      { stroke: '#a0a0b0', grid: { stroke: '#2a2a3e' }, ticks: { stroke: '#2a2a3e' } },
      {
        stroke: '#a0a0b0',
        grid: { stroke: '#2a2a3e' },
        ticks: { stroke: '#2a2a3e' },
        size: 55,
        values: (u, vals) => vals.map(v => v >= 1000 ? (v / 1000).toFixed(1) + 's' : v + 'ms'),
      },
    ],
    series: [
      {},
      {
        label: 'Latency',
        stroke: '#4fc3f7',
        width: 1.5,
        fill: '#4fc3f720',
      },
    ],
    hooks: {
      draw: [drawThresholds],
    },
  };

  let chart = null;
  let resizeObs = null;

  // Defer chart creation until the container is in the DOM and has width
  requestAnimationFrame(() => {
    cfg.width = chartWrap.clientWidth || 400;
    chart = new UPlot(cfg, [[], []], chartWrap);
    resizeObs = new ResizeObserver(() => {
      const w = chartWrap.clientWidth;
      if (w > 0 && chart) chart.setSize({ width: w, height: chartHeight });
    });
    resizeObs.observe(chartWrap);

    // Apply any data already available
    onMetrics();
  });

  /**
   * Handle incoming metrics: update badge, chart data, and diagnostic text.
   */
  function onMetrics() {
    const metrics = store.get('metrics');
    const thresholds = store.get('thresholds') || {};
    const apiThresh = thresholds.apiLatencyMs;
    if (!metrics) return;

    const network = metrics.network || {};
    const status = getApiStatus(network, apiThresh);

    // Update badge
    badgeEl.textContent = badgeText(network, status);
    badgeEl.className = `badge badge-${status}`;

    // Update diagnostic text
    diagEl.textContent = diagnosticText(network, status);
    if (status === 'crit') diagEl.style.color = '#ef5350';
    else if (status === 'warn') diagEl.style.color = '#ffa726';
    else diagEl.style.color = '#a0a0b0';

    // Update chart with history
    if (!chart) return;
    const history = store.get('metricsHistory') || [];
    if (history.length > 0) {
      const timestamps = history.map(h => Math.floor(h.ts / 1000));
      const latencies = history.map(h => {
        const net = h.network || {};
        return net.apiReachable ? (net.apiLatencyMs || 0) : null;
      });
      chart.setData([timestamps, latencies]);
    }
  }

  store.on('metrics', onMetrics);
}

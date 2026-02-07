// claude-monitor.js -- Per-process memory bars with kill buttons and growth rate
// Shows all Claude/Node processes sorted by memory descending

import { fmtMb, el, getStatus } from '../utils.js';

/** Number of snapshots per minute (5-second interval = 12 per minute). */
const SNAPSHOTS_PER_MINUTE = 12;

/**
 * Determine the bar color class based on memory and thresholds.
 * @param {number} memMb
 * @param {{ warn: number, crit: number }|undefined} threshold
 * @returns {string} CSS background color
 */
function barColor(memMb, threshold) {
  const status = getStatus(memMb, threshold);
  if (status === 'crit') return '#ef5350';
  if (status === 'warn') return '#ffa726';
  return '#66bb6a';
}

/**
 * Compute total process memory from a metrics snapshot.
 * @param {object} metrics
 * @returns {number} total MB
 */
function totalProcessMem(metrics) {
  if (!metrics || !metrics.processes) return 0;
  return metrics.processes.reduce((sum, p) => sum + (p.memMb || 0), 0);
}

/**
 * Send a kill request for a given PID.
 * @param {number} pid
 * @returns {Promise<boolean>}
 */
async function killProcess(pid) {
  try {
    const resp = await fetch('/api/actions/kill-process', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pid }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

/**
 * Create a single process row element with bar, label, and kill button.
 * @param {object} proc - { pid, name, memMb }
 * @param {number} maxMem - Maximum memory across all processes (for bar scaling)
 * @param {{ warn: number, crit: number }|undefined} threshold
 * @returns {{ root: HTMLElement, pid: number, update(proc, maxMem): void }}
 */
function createProcessRow(proc, maxMem, threshold) {
  const nameEl = el('span', {
    className: 'text-sm',
    textContent: `${proc.name} (${proc.pid})`,
    style: 'white-space:nowrap;min-width:160px;',
  });

  const barFill = el('div', { className: 'bar-fill' });
  const barContainer = el('div', { className: 'bar-container', style: 'flex:1;' }, [barFill]);

  const memLabel = el('span', {
    className: 'text-sm text-mono',
    style: 'min-width:80px;text-align:right;',
    textContent: fmtMb(proc.memMb),
  });

  const killBtn = el('button', {
    className: 'btn btn-sm btn-danger',
    textContent: 'Kill',
    title: `Kill process ${proc.pid}`,
    onClick: async () => {
      killBtn.disabled = true;
      killBtn.textContent = '...';
      const ok = await killProcess(proc.pid);
      killBtn.textContent = ok ? 'Killed' : 'Fail';
      if (!ok) killBtn.disabled = false;
    },
  });

  const root = el(
    'div',
    {
      className: 'flex-row gap-sm',
      style: 'align-items:center;padding:0.3rem 0;',
      'data-pid': String(proc.pid),
    },
    [nameEl, barContainer, memLabel, killBtn]
  );

  // Set initial bar state
  const widthPct = maxMem > 0 ? Math.max(2, (proc.memMb / maxMem) * 100) : 2;
  barFill.style.width = widthPct + '%';
  barFill.style.background = barColor(proc.memMb, threshold);

  /**
   * Update this row in-place with new process data.
   * @param {object} p - { pid, name, memMb }
   * @param {number} newMax - New maximum memory for scaling
   */
  function update(p, newMax) {
    nameEl.textContent = `${p.name} (${p.pid})`;
    memLabel.textContent = fmtMb(p.memMb);
    const pct = newMax > 0 ? Math.max(2, (p.memMb / newMax) * 100) : 2;
    barFill.style.width = pct + '%';
    barFill.style.background = barColor(p.memMb, threshold);
  }

  return { root, pid: proc.pid, update };
}

/**
 * Create the Claude / Node Processes panel.
 * Renders per-process memory bars with kill buttons and a growth rate indicator.
 *
 * @param {HTMLElement} container - The .panel-body DOM element
 * @param {object} store - Application store with .on() and .get()
 */
export function createClaudeMonitorPanel(container, store) {
  // -- Growth rate indicator --
  const growthEl = el('div', {
    className: 'text-sm text-mono mb-1',
    style: 'color:#a0a0b0;',
    textContent: 'Growth: --',
  });

  // -- Process list container (scrollable, capped height) --
  const listEl = el('div', { style: 'max-height:220px;overflow-y:auto;' });

  container.appendChild(growthEl);
  container.appendChild(listEl);

  /** @type {Map<number, { root: HTMLElement, pid: number, update(proc, max): void }>} */
  let rowMap = new Map();

  /**
   * Handle incoming metrics: rebuild or update process rows.
   */
  function onMetrics() {
    const metrics = store.get('metrics');
    const thresholds = store.get('thresholds') || {};
    const threshold = thresholds.processMemMb;
    if (!metrics || !metrics.processes) return;

    // Sort by memMb descending
    const procs = [...metrics.processes].sort((a, b) => (b.memMb || 0) - (a.memMb || 0));
    const maxMem = procs.length > 0 ? procs[0].memMb : 0;

    // Build a set of current PIDs to detect removed processes
    const currentPids = new Set(procs.map(p => p.pid));
    const existingPids = new Set(rowMap.keys());

    // Check if PIDs changed (need rebuild vs update)
    const pidsChanged =
      currentPids.size !== existingPids.size ||
      procs.some(p => !existingPids.has(p.pid));

    if (pidsChanged) {
      // Full rebuild
      while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
      rowMap = new Map();

      for (const proc of procs) {
        const row = createProcessRow(proc, maxMem, threshold);
        rowMap.set(proc.pid, row);
        listEl.appendChild(row.root);
      }
    } else {
      // In-place update (same PIDs, possibly reordered)
      for (const proc of procs) {
        const row = rowMap.get(proc.pid);
        if (row) row.update(proc, maxMem);
      }

      // Reorder DOM to match descending sort
      for (const proc of procs) {
        const row = rowMap.get(proc.pid);
        if (row) listEl.appendChild(row.root);
      }
    }

    // -- Growth rate calculation --
    const history = store.get('metricsHistory') || [];
    const currentTotal = totalProcessMem(metrics);

    if (history.length >= SNAPSHOTS_PER_MINUTE) {
      const pastSnapshot = history[history.length - SNAPSHOTS_PER_MINUTE];
      const pastTotal = totalProcessMem(pastSnapshot);
      const delta = currentTotal - pastTotal;
      const sign = delta >= 0 ? '+' : '';
      const color = delta > 10 ? '#ffa726' : delta < -10 ? '#66bb6a' : '#a0a0b0';
      growthEl.textContent = `Growth: ${sign}${delta.toFixed(1)} MB/min`;
      growthEl.style.color = color;
    } else {
      growthEl.textContent = `Growth: -- (collecting ${SNAPSHOTS_PER_MINUTE - history.length} more samples)`;
      growthEl.style.color = '#a0a0b0';
    }
  }

  store.on('metrics', onMetrics);

  // Render initial state if data already available
  onMetrics();
}

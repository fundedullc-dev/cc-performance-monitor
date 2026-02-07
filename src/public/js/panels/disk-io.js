// disk-io.js -- Per-drive usage bars with free/total labels
// Shows each disk drive sorted alphabetically with color-coded utilization

import { el, getStatus } from '../utils.js';

/**
 * Format gigabytes to a readable string with appropriate precision.
 * @param {number} gb
 * @returns {string}
 */
function fmtGb(gb) {
  if (gb === null || gb === undefined) return '--';
  if (gb < 1) return (gb * 1024).toFixed(0) + ' MB';
  if (gb < 100) return gb.toFixed(1) + ' GB';
  return gb.toFixed(0) + ' GB';
}

/**
 * Get the bar fill color based on disk usage percentage and thresholds.
 * @param {number} usedPercent
 * @param {{ warn: number, crit: number }|undefined} threshold
 * @returns {string} CSS color
 */
function diskBarColor(usedPercent, threshold) {
  const status = getStatus(usedPercent, threshold);
  if (status === 'crit') return '#ef5350';
  if (status === 'warn') return '#ffa726';
  return '#66bb6a';
}

/**
 * Create a single drive row element with label, bar, and text.
 * @param {object} disk - { letter, totalGb, freeGb, usedPercent }
 * @param {{ warn: number, crit: number }|undefined} threshold
 * @returns {{ root: HTMLElement, update(disk): void, letter: string }}
 */
function createDriveRow(disk, threshold) {
  const letterEl = el('span', {
    className: 'text-sm text-mono',
    style: 'min-width:30px;font-weight:600;',
    textContent: disk.letter + ':',
  });

  const barFill = el('div', { className: 'bar-fill' });
  const barContainer = el('div', { className: 'bar-container', style: 'flex:1;' }, [barFill]);

  const pctEl = el('span', {
    className: 'text-sm text-mono',
    style: 'min-width:45px;text-align:right;',
  });

  const infoEl = el('span', {
    className: 'text-sm text-muted',
    style: 'min-width:140px;text-align:right;white-space:nowrap;',
  });

  const root = el(
    'div',
    { className: 'flex-row gap-sm', style: 'align-items:center;padding:0.4rem 0;' },
    [letterEl, barContainer, pctEl, infoEl]
  );

  /**
   * Apply current disk data to the row elements.
   * @param {object} d - { letter, totalGb, freeGb, usedPercent }
   */
  function applyData(d) {
    const pct = d.usedPercent != null ? d.usedPercent : 0;
    barFill.style.width = Math.max(1, pct) + '%';
    barFill.style.background = diskBarColor(pct, threshold);
    pctEl.textContent = pct.toFixed(1) + '%';

    const statusCls = getStatus(pct, threshold);
    pctEl.className = `text-sm text-mono status-${statusCls}`;

    infoEl.textContent = `${fmtGb(d.freeGb)} free of ${fmtGb(d.totalGb)}`;
    letterEl.textContent = d.letter + ':';
  }

  applyData(disk);

  return {
    root,
    letter: disk.letter,
    update: applyData,
  };
}

/**
 * Create the Disk I/O panel.
 * Renders per-drive usage bars with free/total labels, sorted alphabetically.
 *
 * @param {HTMLElement} container - The .panel-body DOM element
 * @param {object} store - Application store with .on() and .get()
 */
export function createDiskIoPanel(container, store) {
  const listEl = el('div', {});
  container.appendChild(listEl);

  /** @type {Map<string, { root: HTMLElement, update(disk): void, letter: string }>} */
  let rowMap = new Map();

  /**
   * Handle incoming metrics: update or rebuild drive rows.
   */
  function onMetrics() {
    const metrics = store.get('metrics');
    const thresholds = store.get('thresholds') || {};
    const threshold = thresholds.disk;
    if (!metrics || !metrics.disks) return;

    // Sort alphabetically by drive letter
    const disks = [...metrics.disks].sort((a, b) => {
      const la = (a.letter || '').toUpperCase();
      const lb = (b.letter || '').toUpperCase();
      return la < lb ? -1 : la > lb ? 1 : 0;
    });

    // Detect whether the set of drive letters has changed
    const currentLetters = new Set(disks.map(d => d.letter));
    const existingLetters = new Set(rowMap.keys());
    const lettersChanged =
      currentLetters.size !== existingLetters.size ||
      disks.some(d => !existingLetters.has(d.letter));

    if (lettersChanged) {
      // Full rebuild
      while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
      rowMap = new Map();

      for (const disk of disks) {
        const row = createDriveRow(disk, threshold);
        rowMap.set(disk.letter, row);
        listEl.appendChild(row.root);
      }
    } else {
      // In-place update
      for (const disk of disks) {
        const row = rowMap.get(disk.letter);
        if (row) row.update(disk);
      }
    }

    // Show empty state if no disks
    if (disks.length === 0 && !listEl.firstChild) {
      listEl.appendChild(
        el('div', { className: 'text-sm text-muted', textContent: 'No disk data available.' })
      );
    }
  }

  store.on('metrics', onMetrics);

  // Render initial state if data already available
  onMetrics();
}

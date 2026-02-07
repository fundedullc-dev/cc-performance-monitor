// otel-telemetry.js -- Session overview tiles and token statistics
// Panel 5: Telemetry — displays totals from project scans

import { fmtNumber, fmtCurrency, fmtTokens, fmtPercent, el } from '../utils.js';

/**
 * Create a stat tile with a large value and small label.
 * Returns references to update the value in-place.
 * @param {string} label
 * @returns {{ root: HTMLElement, valueEl: HTMLElement }}
 */
function createTile(label) {
  const valueEl = el('span', { className: 'tile-value', textContent: '--' });
  const labelEl = el('span', { className: 'tile-label', textContent: label });
  const root = el('div', { className: 'tile', style: 'flex:1 1 110px;' }, [
    valueEl,
    labelEl,
  ]);
  return { root, valueEl };
}

/**
 * Create the Telemetry panel.
 * Shows session overview tiles (messages, cost, input/output tokens),
 * cache efficiency section with hit ratio bar, and scan metadata.
 *
 * @param {HTMLElement} container - The .panel-body DOM element
 * @param {object} store - Application store with .on() and .get()
 */
export function createOtelTelemetryPanel(container, store) {
  // -- Tiles row --
  const msgTile = createTile('Total Messages');
  const costTile = createTile('Total Cost');
  const inputTile = createTile('Input Tokens');
  const outputTile = createTile('Output Tokens');

  const tileRow = el(
    'div',
    { className: 'flex-row flex-wrap gap-sm', style: 'justify-content:center;' },
    [msgTile.root, costTile.root, inputTile.root, outputTile.root]
  );

  // -- Cache efficiency section --
  const cacheTitle = el('div', {
    className: 'text-sm',
    style: 'font-weight:600;color:#a0a0b0;margin-bottom:0.25rem;',
    textContent: 'Cache Efficiency',
  });

  const cacheWriteVal = el('span', { className: 'text-mono', textContent: '--' });
  const cacheReadVal = el('span', { className: 'text-mono', textContent: '--' });
  const cacheRatioVal = el('span', { className: 'text-mono', textContent: '--' });

  const cacheWriteRow = el('div', { className: 'flex-row gap-sm', style: 'justify-content:space-between;font-size:0.85rem;' }, [
    el('span', { className: 'text-muted', textContent: 'Cache Write Tokens' }),
    cacheWriteVal,
  ]);

  const cacheReadRow = el('div', { className: 'flex-row gap-sm', style: 'justify-content:space-between;font-size:0.85rem;' }, [
    el('span', { className: 'text-muted', textContent: 'Cache Read Tokens' }),
    cacheReadVal,
  ]);

  const cacheRatioRow = el('div', { className: 'flex-row gap-sm', style: 'justify-content:space-between;font-size:0.85rem;' }, [
    el('span', { className: 'text-muted', textContent: 'Cache Hit Ratio' }),
    cacheRatioVal,
  ]);

  // Horizontal bar for cache hit ratio
  const barFill = el('div', {
    className: 'bar-fill',
    style: 'background:#66bb6a;width:0%;',
  });
  const barContainer = el('div', { className: 'bar-container', style: 'margin-top:0.3rem;' }, [barFill]);

  const cacheSection = el('div', { className: 'mt-2' }, [
    cacheTitle,
    cacheWriteRow,
    cacheReadRow,
    cacheRatioRow,
    barContainer,
  ]);

  // -- Bottom metadata --
  const scannedEl = el('span', { className: 'text-sm text-muted', textContent: 'Last scanned: --' });
  const projectCountEl = el('span', { className: 'text-sm text-muted', textContent: 'Projects: --' });

  const metaRow = el(
    'div',
    { className: 'flex-row mt-2', style: 'justify-content:space-between;' },
    [scannedEl, projectCountEl]
  );

  // -- Assemble DOM --
  container.appendChild(tileRow);
  container.appendChild(cacheSection);
  container.appendChild(metaRow);

  /**
   * Handle incoming project data and update all tile values.
   */
  function onProjects() {
    const data = store.get('projects');
    if (!data || !data.totals) return;

    const t = data.totals;

    // Update tiles
    msgTile.valueEl.textContent = fmtNumber(t.messages);
    costTile.valueEl.textContent = fmtCurrency(t.cost);
    inputTile.valueEl.textContent = fmtTokens(t.inputTokens);
    outputTile.valueEl.textContent = fmtTokens(t.outputTokens);

    // Cache stats
    const cacheWrite = t.cacheWriteTokens || 0;
    const cacheRead = t.cacheReadTokens || 0;
    const inputTokens = t.inputTokens || 0;

    cacheWriteVal.textContent = fmtTokens(cacheWrite);
    cacheReadVal.textContent = fmtTokens(cacheRead);

    // Cache hit ratio: cacheRead / (cacheRead + inputTokens)
    const denominator = cacheRead + inputTokens;
    const ratio = denominator > 0 ? (cacheRead / denominator) * 100 : 0;
    cacheRatioVal.textContent = fmtPercent(ratio);
    barFill.style.width = ratio.toFixed(1) + '%';

    // Metadata
    if (data.scannedAt) {
      const d = new Date(data.scannedAt);
      scannedEl.textContent = 'Last scanned: ' + d.toLocaleTimeString();
    }

    const projectKeys = data.projects ? Object.keys(data.projects) : [];
    projectCountEl.textContent = 'Projects: ' + projectKeys.length;
  }

  store.on('projects', onProjects);

  // Render initial state if data already available
  onProjects();
}

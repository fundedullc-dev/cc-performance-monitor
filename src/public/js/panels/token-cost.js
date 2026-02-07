// token-cost.js -- Sortable project table, cost-by-model donut, project modal, export
// Panel 6: Token & Cost Tracker — the main cost tracking panel

import { createDonut } from '../donut.js';
import { fmtTokens, fmtCurrency, fmtNumber, el } from '../utils.js';

/** Model display colors for the donut chart. */
const MODEL_COLORS = {
  opus: '#ef5350',
  sonnet: '#4fc3f7',
  haiku: '#66bb6a',
};

/**
 * Derive a friendly project name from its key.
 * Keys follow the pattern "D--repos-fundedu-email-pipeline-dev".
 * Split on "--", drop the first segment (drive letter), join the rest with "/".
 *
 * @param {string} key
 * @returns {string}
 */
function friendlyName(key) {
  const parts = key.split('--');
  if (parts.length <= 1) return key;
  return parts.slice(1).join('/');
}

/**
 * Determine which model family a model ID belongs to (for coloring).
 * @param {string} modelId
 * @returns {string} One of 'opus', 'sonnet', 'haiku', or the raw ID
 */
function modelFamily(modelId) {
  const lower = (modelId || '').toLowerCase();
  if (lower.includes('opus')) return 'opus';
  if (lower.includes('sonnet')) return 'sonnet';
  if (lower.includes('haiku')) return 'haiku';
  return modelId;
}

/**
 * Get the donut color for a model family string.
 * @param {string} family
 * @returns {string}
 */
function modelColor(family) {
  return MODEL_COLORS[family] || '#ba68c8';
}

/**
 * Column definitions for the sortable project table.
 * Each entry: { key, label, align, format, sortKey }
 */
const COLUMNS = [
  { key: 'name',        label: 'Project',      align: 'left',  format: (v) => v,            sortKey: 'name' },
  { key: 'sessions',    label: 'Sessions',      align: 'right', format: (v) => fmtNumber(v), sortKey: 'sessions' },
  { key: 'inputTokens', label: 'Input Tokens',  align: 'right', format: (v) => fmtTokens(v), sortKey: 'inputTokens' },
  { key: 'outputTokens',label: 'Output Tokens', align: 'right', format: (v) => fmtTokens(v), sortKey: 'outputTokens' },
  { key: 'cacheTokens', label: 'Cache Tokens',  align: 'right', format: (v) => fmtTokens(v), sortKey: 'cacheTokens' },
  { key: 'cost',        label: 'Cost',          align: 'right', format: (v) => fmtCurrency(v), sortKey: 'cost' },
];

/**
 * Create the Token & Cost Tracker panel.
 *
 * Sections:
 *   A. Sortable project table
 *   B. Cost by model donut chart
 *   C. Project deep-dive modal (on row click)
 *   D. Export button
 *
 * @param {HTMLElement} container - The .panel-body DOM element
 * @param {object} store - Application store with .on() and .get()
 */
export function createTokenCostPanel(container, store) {
  // -- Sort state --
  let sortCol = 'cost';
  let sortAsc = false;

  // ====== Section A: Sortable Project Table ======

  const tableWrapper = el('div', { style: 'overflow-x:auto;max-height:180px;overflow-y:auto;' });
  const table = el('table', { className: 'data-table' });
  const thead = el('thead');
  const headerRow = el('tr');
  const tbody = el('tbody');

  // Build header cells
  const headerCells = COLUMNS.map((col) => {
    const th = el('th', {
      className: 'sortable' + (col.sortKey === sortCol ? (sortAsc ? ' sort-asc' : ' sort-desc') : ''),
      textContent: col.label,
      onClick: () => {
        if (sortCol === col.sortKey) {
          sortAsc = !sortAsc;
        } else {
          sortCol = col.sortKey;
          sortAsc = col.key === 'name'; // name defaults asc, numbers default desc
        }
        updateSortIndicators();
        rebuildRows();
      },
    });
    if (col.align === 'right') th.style.textAlign = 'right';
    return th;
  });

  headerCells.forEach((th) => headerRow.appendChild(th));
  thead.appendChild(headerRow);
  table.appendChild(thead);
  table.appendChild(tbody);
  tableWrapper.appendChild(table);

  // ====== Section B: Cost by Model Donut ======

  const donutSection = el('div', { className: 'mt-2' }, [
    el('div', {
      className: 'text-sm',
      style: 'font-weight:600;color:#a0a0b0;margin-bottom:0.5rem;',
      textContent: 'Cost by Model',
    }),
  ]);

  const donutWrap = el('div', {
    className: 'flex-row gap-md mt-1',
    style: 'align-items:flex-start;justify-content:center;',
  });
  donutSection.appendChild(donutWrap);

  const donut = createDonut(donutWrap);

  // ====== Section D: Export Button ======

  const exportBtn = el('button', {
    className: 'btn btn-sm btn-primary',
    textContent: 'Export Data',
    onClick: () => {
      // Trigger download via hidden link
      const link = document.createElement('a');
      link.href = '/api/export';
      link.download = '';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    },
  });

  const actionRow = el('div', { className: 'mt-2', style: 'text-align:right;' }, [exportBtn]);

  // -- Assemble DOM: table + donut side-by-side, export below --
  const mainRow = el('div', {
    style: 'display:flex;gap:0.75rem;align-items:flex-start;',
  }, [
    el('div', { style: 'flex:1;min-width:0;' }, [tableWrapper]),
    el('div', { style: 'flex:0 0 auto;' }, [donutSection]),
  ]);
  container.appendChild(mainRow);
  container.appendChild(actionRow);

  // -- Data cache for row building --
  /** @type {{ key: string, name: string, sessions: number, inputTokens: number, outputTokens: number, cacheTokens: number, cost: number, data: object }[]} */
  let rowData = [];

  /**
   * Update the CSS classes on header cells to reflect current sort state.
   */
  function updateSortIndicators() {
    COLUMNS.forEach((col, i) => {
      const th = headerCells[i];
      th.className = 'sortable';
      if (col.sortKey === sortCol) {
        th.className += sortAsc ? ' sort-asc' : ' sort-desc';
      }
    });
  }

  /**
   * Sort rowData according to the current sort column and direction,
   * then rebuild table body rows.
   */
  function rebuildRows() {
    // Sort
    const sorted = [...rowData].sort((a, b) => {
      let valA = a[sortCol];
      let valB = b[sortCol];
      if (typeof valA === 'string') {
        valA = valA.toLowerCase();
        valB = (valB || '').toLowerCase();
        return sortAsc ? valA.localeCompare(valB) : valB.localeCompare(valA);
      }
      return sortAsc ? valA - valB : valB - valA;
    });

    // Clear and rebuild tbody
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);

    for (const row of sorted) {
      const tr = el('tr', {
        style: 'cursor:pointer;',
        onClick: () => showProjectModal(row.key, row.data),
      });

      COLUMNS.forEach((col) => {
        const value = row[col.key];
        const td = el('td', {
          textContent: col.format(value),
        });
        if (col.align === 'right') {
          td.className = 'num';
        }
        tr.appendChild(td);
      });

      tbody.appendChild(tr);
    }
  }

  /**
   * Aggregate byModel data across all projects to produce donut segments.
   * @param {object} projects - Map of project key to project data
   * @returns {{ label: string, value: number, color: string }[]}
   */
  function aggregateByModel(projects) {
    const modelMap = {};

    for (const projData of Object.values(projects)) {
      if (!projData.byModel) continue;
      for (const [modelId, stats] of Object.entries(projData.byModel)) {
        const family = modelFamily(modelId);
        if (!modelMap[family]) {
          modelMap[family] = { label: family, value: 0, color: modelColor(family) };
        }
        modelMap[family].value += stats.cost || 0;
      }
    }

    // Sort by value descending for consistent ordering
    return Object.values(modelMap).sort((a, b) => b.value - a.value);
  }

  // ====== Section C: Project Deep-Dive Modal ======

  /**
   * Show a modal with per-model breakdown for a project.
   * @param {string} key - Project key
   * @param {object} projData - Project data object
   */
  function showProjectModal(key, projData) {
    // Remove any existing modal
    const existing = document.querySelector('.modal-backdrop[data-panel="token-cost"]');
    if (existing) existing.remove();

    const name = friendlyName(key);

    // Per-model table
    const modalTable = el('table', { className: 'data-table' });
    const mThead = el('thead');
    const mHeaderRow = el('tr');
    const modelCols = ['Model', 'Messages', 'Input Tokens', 'Output Tokens', 'Cache Write', 'Cache Read', 'Cost'];
    modelCols.forEach((label, i) => {
      const th = el('th', { textContent: label });
      if (i > 0) th.style.textAlign = 'right';
      mHeaderRow.appendChild(th);
    });
    mThead.appendChild(mHeaderRow);
    modalTable.appendChild(mThead);

    const mTbody = el('tbody');
    if (projData.byModel) {
      for (const [modelId, stats] of Object.entries(projData.byModel)) {
        const tr = el('tr');
        const vals = [
          modelId,
          fmtNumber(stats.messages),
          fmtTokens(stats.inputTokens),
          fmtTokens(stats.outputTokens),
          fmtTokens(stats.cacheWriteTokens),
          fmtTokens(stats.cacheReadTokens),
          fmtCurrency(stats.cost),
        ];
        vals.forEach((v, i) => {
          const td = el('td', { textContent: v });
          if (i > 0) td.className = 'num';
          tr.appendChild(td);
        });
        mTbody.appendChild(tr);
      }
    }
    modalTable.appendChild(mTbody);

    // Last activity
    const lastActivity = projData.lastActivity
      ? new Date(projData.lastActivity).toLocaleString()
      : '--';
    const activityEl = el('div', {
      className: 'text-sm text-muted mt-2',
      textContent: 'Last activity: ' + lastActivity,
    });

    // Close button
    const closeBtn = el('button', {
      className: 'modal-close',
      textContent: '\u00D7',
      title: 'Close',
    });

    const modalHeader = el('div', { className: 'modal-header' }, [
      el('h3', { textContent: name }),
      closeBtn,
    ]);

    const modalBody = el('div', { className: 'modal-body' }, [
      el('div', { style: 'overflow-x:auto;' }, [modalTable]),
      activityEl,
    ]);

    const modal = el('div', { className: 'modal' }, [modalHeader, modalBody]);

    const backdrop = el('div', {
      className: 'modal-backdrop fade-in',
      'data-panel': 'token-cost',
    }, [modal]);

    // Close on backdrop click or close button
    function close() {
      backdrop.remove();
    }
    closeBtn.addEventListener('click', close);
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });

    document.body.appendChild(backdrop);
  }

  /**
   * Handle incoming project data: rebuild table rows and update donut.
   */
  function onProjects() {
    const data = store.get('projects');
    if (!data || !data.projects) return;

    // Build flat row data
    rowData = Object.entries(data.projects).map(([key, proj]) => ({
      key,
      name: friendlyName(key),
      sessions: proj.sessions || 0,
      inputTokens: proj.totalInputTokens || 0,
      outputTokens: proj.totalOutputTokens || 0,
      cacheTokens: (proj.totalCacheWriteTokens || 0) + (proj.totalCacheReadTokens || 0),
      cost: proj.totalCost || 0,
      data: proj,
    }));

    rebuildRows();

    // Update donut with model-level aggregation
    const segments = aggregateByModel(data.projects);
    donut.update(segments);
  }

  store.on('projects', onProjects);

  // Render initial state if data already available
  onProjects();
}

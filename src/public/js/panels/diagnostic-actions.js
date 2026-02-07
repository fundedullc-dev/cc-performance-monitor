// diagnostic-actions.js -- Contextual action cards based on current system state
// Panel 7: Diagnostics & Actions — analyzes metrics and generates issue cards

import { fmtPercent, fmtMb, fmtDuration, el, getStatus, copyToClipboard } from '../utils.js';

/** Status-to-border-color mapping for action cards. */
const STATUS_BORDERS = {
  ok: '#66bb6a',
  warn: '#ffa726',
  crit: '#ef5350',
};

/**
 * Create a single action card element.
 * @param {{ title: string, description: string, status: 'ok'|'warn'|'crit', action?: { label: string, onClick: function } }} card
 * @returns {HTMLElement}
 */
function createCard(card) {
  const borderColor = STATUS_BORDERS[card.status] || STATUS_BORDERS.ok;

  const titleEl = el('div', {
    style: 'font-weight:600;font-size:0.9rem;margin-bottom:0.25rem;',
    className: `status-${card.status}`,
    textContent: card.title,
  });

  const descEl = el('div', {
    className: 'text-sm',
    style: 'color:#a0a0b0;',
    textContent: card.description,
  });

  const children = [titleEl, descEl];

  if (card.action) {
    const btn = el('button', {
      className: 'btn btn-sm btn-danger mt-1',
      textContent: card.action.label,
      onClick: card.action.onClick,
    });
    children.push(btn);
  }

  return el('div', {
    style: `background:#22223a;border:1px solid ${borderColor};border-left:3px solid ${borderColor};border-radius:6px;padding:0.4rem 0.6rem;margin-bottom:0.35rem;`,
  }, children);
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
 * Generate a plain-text diagnostic report from current metrics.
 * @param {object} metrics - Current metrics snapshot
 * @param {{ title: string, description: string }[]} activeCards - Currently displayed issue cards
 * @returns {string}
 */
function buildReport(metrics, activeCards) {
  const lines = [];
  const now = new Date().toISOString();

  lines.push('CC Performance Monitor -- Diagnostic Report');
  lines.push('Generated: ' + now);
  lines.push('');

  // CPU
  const cpuPct = metrics.cpu ? metrics.cpu.percent : null;
  lines.push('CPU: ' + (cpuPct !== null ? cpuPct.toFixed(1) + '%' : '--'));

  // RAM
  if (metrics.ram) {
    lines.push(
      'RAM: ' + fmtMb(metrics.ram.usedMb) + ' / ' + fmtMb(metrics.ram.totalMb) +
      ' (' + fmtPercent(metrics.ram.percent) + ')'
    );
  } else {
    lines.push('RAM: --');
  }

  // API
  if (metrics.network) {
    lines.push(
      'API Latency: ' + fmtDuration(metrics.network.apiLatencyMs) +
      ' (reachable: ' + (metrics.network.apiReachable ? 'yes' : 'no') + ')'
    );
  } else {
    lines.push('API Latency: --');
  }

  // Defender
  if (metrics.defender) {
    lines.push('Defender: ' + (metrics.defender.realtimeEnabled ? 'enabled' : 'disabled'));
  } else {
    lines.push('Defender: --');
  }

  // Disks
  if (metrics.disks && metrics.disks.length > 0) {
    const diskSummaries = metrics.disks.map((d) => {
      const letter = d.letter || d.mount || '?';
      return letter + ': ' + fmtPercent(d.usedPercent) + ' used (' + (d.freeGb != null ? d.freeGb.toFixed(1) : '?') + 'GB free)';
    });
    lines.push('Disks: ' + diskSummaries.join(', '));
  } else {
    lines.push('Disks: --');
  }

  // Top processes by memory
  if (metrics.processes && metrics.processes.length > 0) {
    const top5 = [...metrics.processes]
      .sort((a, b) => (b.memMb || 0) - (a.memMb || 0))
      .slice(0, 5);
    const procLines = top5.map((p) => '  ' + p.name + ' (PID ' + p.pid + '): ' + fmtMb(p.memMb));
    lines.push('Top Processes:');
    lines.push(...procLines);
  } else {
    lines.push('Top Processes: --');
  }

  // Active issues
  // Filter out the "System Healthy" card since it indicates no issues
  const issues = activeCards.filter((c) => c.title !== 'System Healthy');
  if (issues.length > 0) {
    lines.push('Active Issues:');
    issues.forEach((c) => lines.push('  - ' + c.title + ': ' + c.description));
  } else {
    lines.push('Active Issues: none');
  }

  return lines.join('\n');
}

/**
 * Create the Diagnostics & Actions panel.
 * Analyzes current metrics and generates contextual action cards.
 * Includes a "Copy Diagnostic Report" button at the bottom.
 *
 * @param {HTMLElement} container - The .panel-body DOM element
 * @param {object} store - Application store with .on() and .get()
 */
export function createDiagnosticActionsPanel(container, store) {
  // -- Card list container --
  const cardList = el('div', {});

  // -- Copy report button --
  const copyBtn = el('button', {
    className: 'btn btn-sm btn-primary',
    textContent: 'Copy Diagnostic Report',
    onClick: async () => {
      const metrics = store.get('metrics');
      if (!metrics) return;
      const report = buildReport(metrics, lastCards);
      const ok = await copyToClipboard(report);
      copyBtn.textContent = ok ? 'Copied!' : 'Failed';
      setTimeout(() => { copyBtn.textContent = 'Copy Diagnostic Report'; }, 2000);
    },
  });

  const bottomRow = el('div', { className: 'mt-2', style: 'text-align:center;' }, [copyBtn]);

  container.appendChild(cardList);
  container.appendChild(bottomRow);

  /** Track the last set of card descriptors for the report builder. */
  let lastCards = [];

  /**
   * Analyze metrics and generate action card descriptors.
   * @param {object} metrics - Current metrics snapshot
   * @param {object} thresholds - Threshold configuration
   * @returns {{ title: string, description: string, status: 'ok'|'warn'|'crit', action?: { label: string, onClick: function } }[]}
   */
  function generateCards(metrics, thresholds) {
    const cards = [];

    // 1. High RAM processes
    if (metrics.processes && thresholds.processMemMb) {
      for (const proc of metrics.processes) {
        if (proc.memMb > thresholds.processMemMb.warn) {
          const status = getStatus(proc.memMb, thresholds.processMemMb);
          cards.push({
            title: 'High Memory Process',
            description: proc.name + ' (PID ' + proc.pid + ') is using ' + fmtMb(proc.memMb),
            status,
            action: {
              label: 'Kill Process',
              onClick: async (e) => {
                const btn = e.target;
                btn.disabled = true;
                btn.textContent = '...';
                const ok = await killProcess(proc.pid);
                btn.textContent = ok ? 'Killed' : 'Failed';
                if (!ok) btn.disabled = false;
              },
            },
          });
        }
      }
    }

    // 2. Defender active
    if (metrics.defender && metrics.defender.realtimeEnabled === true) {
      cards.push({
        title: 'Windows Defender Active',
        description: 'Real-time protection is enabled. Consider adding exclusions for node_modules and .claude directories.',
        status: 'warn',
      });
    }

    // 3. API slow
    if (metrics.network && thresholds.apiLatency && metrics.network.apiReachable) {
      if (metrics.network.apiLatencyMs > thresholds.apiLatency.warn) {
        const status = getStatus(metrics.network.apiLatencyMs, thresholds.apiLatency);
        cards.push({
          title: 'API Latency High',
          description: 'Anthropic API responding in ' + fmtDuration(metrics.network.apiLatencyMs),
          status,
        });
      }
    }

    // 4. API unreachable
    if (metrics.network && metrics.network.apiReachable === false) {
      cards.push({
        title: 'API Unreachable',
        description: 'Cannot reach api.anthropic.com. Error: ' + (metrics.network.error || 'unknown'),
        status: 'crit',
      });
    }

    // 5. High disk usage
    if (metrics.disks && thresholds.disk) {
      for (const disk of metrics.disks) {
        if (disk.usedPercent > thresholds.disk.warn) {
          const status = getStatus(disk.usedPercent, thresholds.disk);
          const letter = disk.letter || disk.mount || '?';
          const freeGb = disk.freeGb != null ? disk.freeGb.toFixed(1) : '?';
          cards.push({
            title: 'Disk Space Low',
            description: letter + ': drive is ' + fmtPercent(disk.usedPercent) + ' full (' + freeGb + 'GB free)',
            status,
          });
        }
      }
    }

    // 6. High CPU
    if (metrics.cpu && thresholds.cpu) {
      if (metrics.cpu.percent > thresholds.cpu.warn) {
        const status = getStatus(metrics.cpu.percent, thresholds.cpu);
        cards.push({
          title: 'High CPU Usage',
          description: 'CPU at ' + fmtPercent(metrics.cpu.percent),
          status,
        });
      }
    }

    // 7. All OK fallback
    if (cards.length === 0) {
      cards.push({
        title: 'System Healthy',
        description: 'No issues detected. All metrics within normal range.',
        status: 'ok',
      });
    }

    return cards;
  }

  /**
   * Handle incoming metrics: regenerate action cards.
   */
  function onMetrics() {
    const metrics = store.get('metrics');
    const thresholds = store.get('thresholds') || {};
    if (!metrics) return;

    const cards = generateCards(metrics, thresholds);
    lastCards = cards;

    // Clear and rebuild card list
    while (cardList.firstChild) cardList.removeChild(cardList.firstChild);

    for (const card of cards) {
      cardList.appendChild(createCard(card));
    }
  }

  store.on('metrics', onMetrics);

  // Render initial state if data already available
  onMetrics();
}

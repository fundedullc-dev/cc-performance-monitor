// donut.js -- CSS conic-gradient donut chart (pure DOM, no canvas)
// Browser ES module, no Node.js dependencies
//
// Required CSS (add to your stylesheet):
//
//   .donut-container {
//     width: 150px;
//     height: 150px;
//     border-radius: 50%;
//     position: relative;
//     display: flex;
//     align-items: center;
//     justify-content: center;
//   }
//
//   .donut-hole {
//     width: 100px;
//     height: 100px;
//     border-radius: 50%;
//     background: #0f0f1a;
//     position: absolute;
//     display: flex;
//     align-items: center;
//     justify-content: center;
//     font-weight: bold;
//     color: #e0e0e0;
//   }
//
//   .donut-legend {
//     display: flex;
//     flex-direction: column;
//     gap: 4px;
//     font-size: 0.85rem;
//   }
//
//   .donut-legend-item {
//     display: flex;
//     flex-direction: row;
//     align-items: center;
//     gap: 6px;
//   }
//
//   .donut-swatch {
//     width: 12px;
//     height: 12px;
//     border-radius: 2px;
//     display: inline-block;
//     flex-shrink: 0;
//   }

/**
 * Create a donut chart using CSS conic-gradient.
 *
 * @param {HTMLElement} el - Container element to render into
 * @param {{ label: string, value: number, color: string }[]} [segments=[]] - Initial segments
 * @returns {{ update(segments: { label: string, value: number, color: string }[]): void }}
 */
export function createDonut(el, segments = []) {
  const container = document.createElement('div');
  container.className = 'donut-container';

  const hole = document.createElement('div');
  hole.className = 'donut-hole';

  const legend = document.createElement('div');
  legend.className = 'donut-legend';

  container.appendChild(hole);
  el.appendChild(container);
  el.appendChild(legend);

  /**
   * Build a single legend item using safe DOM construction.
   * @param {{ label: string, value: number, color: string }} seg
   * @returns {HTMLElement}
   */
  function buildLegendItem(seg) {
    const item = document.createElement('div');
    item.className = 'donut-legend-item';

    const swatch = document.createElement('span');
    swatch.className = 'donut-swatch';
    swatch.style.background = seg.color;

    const label = document.createElement('span');
    label.textContent = `${seg.label}: $${seg.value.toFixed(2)}`;

    item.appendChild(swatch);
    item.appendChild(label);
    return item;
  }

  /**
   * Render or re-render the donut with new segment data.
   * @param {{ label: string, value: number, color: string }[]} segs
   */
  function render(segs) {
    const total = segs.reduce((sum, seg) => sum + seg.value, 0);

    if (total === 0) {
      container.style.background = '#2a2a3e';
      hole.textContent = '--';
      // Clear legend safely
      while (legend.firstChild) legend.removeChild(legend.firstChild);
      return;
    }

    // Build conic-gradient stops
    const gradientParts = [];
    let cumPercent = 0;
    for (const seg of segs) {
      const pct = (seg.value / total) * 100;
      gradientParts.push(`${seg.color} ${cumPercent}% ${cumPercent + pct}%`);
      cumPercent += pct;
    }
    container.style.background = `conic-gradient(${gradientParts.join(', ')})`;

    // Center label shows total
    hole.textContent = '$' + total.toFixed(2);

    // Rebuild legend using safe DOM methods
    while (legend.firstChild) legend.removeChild(legend.firstChild);
    for (const seg of segs) {
      legend.appendChild(buildLegendItem(seg));
    }
  }

  render(segments);

  return { update: render };
}

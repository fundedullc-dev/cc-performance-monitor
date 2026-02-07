// chart-factory.js -- uPlot wrapper with preset chart creators
// Browser ES module, no Node.js dependencies
//
// REQUIREMENT: uPlot must be loaded globally before this module is used.
// Add this to index.html BEFORE the <script type="module" src="/js/app.js">:
//
//   <link rel="stylesheet" href="/vendor/uPlot.min.css">
//   <script src="/vendor/uPlot.iife.min.js"></script>

/**
 * Safely access the global uPlot constructor.
 * @returns {typeof uPlot}
 */
function getUPlot() {
  if (!window.uPlot) {
    throw new Error('uPlot is not loaded. Include uPlot.iife.min.js before app.js.');
  }
  return window.uPlot;
}

/**
 * Base options shared across chart types.
 */
function baseOpts(title, width, height) {
  return {
    title,
    width,
    height,
    cursor: { show: true, drag: { x: false, y: false } },
    scales: { x: { time: true } },
    axes: [
      { stroke: '#a0a0b0', grid: { stroke: '#2a2a3e' }, ticks: { stroke: '#2a2a3e' } },
      { stroke: '#a0a0b0', grid: { stroke: '#2a2a3e' }, ticks: { stroke: '#2a2a3e' }, size: 50 },
    ],
  };
}

/**
 * Attach a ResizeObserver on the container element to keep the chart width
 * synchronized with its parent.
 */
function observeResize(el, chart, height) {
  const ro = new ResizeObserver(() => {
    const w = el.clientWidth;
    if (w > 0) chart.setSize({ width: w, height });
  });
  ro.observe(el);
  return ro;
}

/**
 * Create a tiny sparkline chart -- no axes, no cursor, 40px tall.
 * Single series rendered as a thin line.
 *
 * @param {HTMLElement} el - Container element
 * @param {object} [opts={}] - Override options: { color, height }
 * @returns {{ chart: uPlot, update(timestamps: number[], values: number[]): void, destroy(): void }}
 */
export function createSparkline(el, opts = {}) {
  const UPlot = getUPlot();
  const color = opts.color || '#4fc3f7';
  const height = opts.height || 40;

  const cfg = {
    width: el.clientWidth || 120,
    height,
    cursor: { show: false },
    select: { show: false },
    legend: { show: false },
    scales: { x: { time: true }, y: { auto: true } },
    axes: [
      { show: false },
      { show: false },
    ],
    series: [
      {},
      { stroke: color, width: 1.5, fill: color + '20' },
    ],
  };

  const chart = new UPlot(cfg, [[], []], el);
  const ro = observeResize(el, chart, height);

  return {
    chart,
    /**
     * @param {number[]} timestamps - Unix timestamps (seconds)
     * @param {number[]} values - Data values
     */
    update(timestamps, values) {
      chart.setData([timestamps, values]);
    },
    destroy() {
      ro.disconnect();
      chart.destroy();
    },
  };
}

/**
 * Create a full time-series chart with time x-axis and one or more series.
 *
 * @param {HTMLElement} el - Container element
 * @param {object} [opts={}] - Override options: { title, height, series: [{ label, color }] }
 * @returns {{ chart: uPlot, update(data: number[][]): void, destroy(): void }}
 */
export function createTimeSeries(el, opts = {}) {
  const UPlot = getUPlot();
  const height = opts.height || 200;
  const title = opts.title || '';

  const defaultColors = ['#4fc3f7', '#81c784', '#ffb74d', '#e57373', '#ba68c8', '#4dd0e1'];
  const seriesDefs = (opts.series || [{ label: 'Value' }]).map((s, i) => ({
    label: s.label || `Series ${i + 1}`,
    stroke: s.color || defaultColors[i % defaultColors.length],
    width: 1.5,
  }));

  const cfg = {
    ...baseOpts(title, el.clientWidth || 400, height),
    series: [
      {},
      ...seriesDefs,
    ],
  };

  // Start with empty arrays: one per series plus timestamps
  const emptyData = Array.from({ length: seriesDefs.length + 1 }, () => []);
  const chart = new UPlot(cfg, emptyData, el);
  const ro = observeResize(el, chart, height);

  return {
    chart,
    /**
     * @param {number[][]} data - uPlot-format: [timestamps, ...seriesArrays]
     */
    update(data) {
      chart.setData(data);
    },
    destroy() {
      ro.disconnect();
      chart.destroy();
    },
  };
}

/**
 * Create an area chart (time series with semi-transparent fills).
 *
 * @param {HTMLElement} el - Container element
 * @param {object} [opts={}] - Override options: { title, height, series: [{ label, color }] }
 * @returns {{ chart: uPlot, update(data: number[][]): void, destroy(): void }}
 */
export function createAreaChart(el, opts = {}) {
  const UPlot = getUPlot();
  const height = opts.height || 200;
  const title = opts.title || '';

  const defaultColors = ['#4fc3f7', '#81c784', '#ffb74d', '#e57373', '#ba68c8', '#4dd0e1'];
  const seriesDefs = (opts.series || [{ label: 'Value' }]).map((s, i) => {
    const color = s.color || defaultColors[i % defaultColors.length];
    return {
      label: s.label || `Series ${i + 1}`,
      stroke: color,
      width: 1.5,
      fill: color + '40',  // Semi-transparent fill
    };
  });

  const cfg = {
    ...baseOpts(title, el.clientWidth || 400, height),
    series: [
      {},
      ...seriesDefs,
    ],
  };

  const emptyData = Array.from({ length: seriesDefs.length + 1 }, () => []);
  const chart = new UPlot(cfg, emptyData, el);
  const ro = observeResize(el, chart, height);

  return {
    chart,
    /**
     * @param {number[][]} data - uPlot-format: [timestamps, ...seriesArrays]
     */
    update(data) {
      chart.setData(data);
    },
    destroy() {
      ro.disconnect();
      chart.destroy();
    },
  };
}

/**
 * Create a bar-style chart. Uses uPlot's paths.bars() factory when available,
 * otherwise falls back to a filled area chart as a visual substitute.
 *
 * @param {HTMLElement} el - Container element
 * @param {object} [opts={}] - Override options: { title, height, series: [{ label, color }] }
 * @returns {{ chart: uPlot, update(data: number[][]): void, destroy(): void }}
 */
export function createBarChart(el, opts = {}) {
  const UPlot = getUPlot();
  const height = opts.height || 200;
  const title = opts.title || '';

  const defaultColors = ['#4fc3f7', '#81c784', '#ffb74d', '#e57373', '#ba68c8', '#4dd0e1'];

  // Check if uPlot.paths.bars is available (uPlot >= 1.6.18)
  const hasBars = UPlot.paths && typeof UPlot.paths.bars === 'function';

  const seriesDefs = (opts.series || [{ label: 'Value' }]).map((s, i) => {
    const color = s.color || defaultColors[i % defaultColors.length];
    const def = {
      label: s.label || `Series ${i + 1}`,
      stroke: color,
      width: 1,
      fill: color + '99',
    };
    if (hasBars) {
      // 60% bar width relative to data spacing, 0px radius
      def.paths = UPlot.paths.bars({ size: [0.6, 0] });
    }
    return def;
  });

  const cfg = {
    ...baseOpts(title, el.clientWidth || 400, height),
    series: [
      {},
      ...seriesDefs,
    ],
  };

  const emptyData = Array.from({ length: seriesDefs.length + 1 }, () => []);
  const chart = new UPlot(cfg, emptyData, el);
  const ro = observeResize(el, chart, height);

  return {
    chart,
    /**
     * @param {number[][]} data - uPlot-format: [timestamps, ...seriesArrays]
     */
    update(data) {
      chart.setData(data);
    },
    destroy() {
      ro.disconnect();
      chart.destroy();
    },
  };
}

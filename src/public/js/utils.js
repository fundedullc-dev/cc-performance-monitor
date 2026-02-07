// utils.js -- Formatting helpers and DOM utilities
// Browser ES module, no Node.js dependencies

/**
 * Format a byte count into a human-readable string.
 * @param {number|null|undefined} bytes
 * @returns {string}
 */
export function fmtBytes(bytes) {
  if (bytes === null || bytes === undefined) return '--';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
}

/**
 * Format megabytes into a human-readable string.
 * @param {number|null|undefined} mb
 * @returns {string}
 */
export function fmtMb(mb) {
  if (mb === null || mb === undefined) return '--';
  if (mb < 1024) return mb.toFixed(0) + ' MB';
  return (mb / 1024).toFixed(2) + ' GB';
}

/**
 * Format a duration in milliseconds into a human-readable string.
 * @param {number|null|undefined} ms
 * @returns {string}
 */
export function fmtDuration(ms) {
  if (ms === null || ms === undefined) return '--';
  if (ms < 1000) return ms.toFixed(0) + 'ms';
  if (ms < 60000) return (ms / 1000).toFixed(1) + 's';
  return (ms / 60000).toFixed(1) + 'm';
}

/**
 * Format a USD currency value with appropriate precision.
 * @param {number|null|undefined} usd
 * @returns {string}
 */
export function fmtCurrency(usd) {
  if (usd === null || usd === undefined) return '--';
  if (usd < 0.01) return '$' + usd.toFixed(4);
  if (usd < 1) return '$' + usd.toFixed(3);
  return '$' + usd.toFixed(2);
}

/**
 * Format a number as a percentage string.
 * @param {number|null|undefined} n
 * @param {number} [decimals=1]
 * @returns {string}
 */
export function fmtPercent(n, decimals = 1) {
  if (n === null || n === undefined) return '--';
  return n.toFixed(decimals) + '%';
}

/**
 * Format a number with locale-aware thousand separators.
 * @param {number|null|undefined} n
 * @returns {string}
 */
export function fmtNumber(n) {
  if (n === null || n === undefined) return '--';
  return n.toLocaleString();
}

/**
 * Format a token count into a compact string (K/M suffixes).
 * @param {number|null|undefined} n
 * @returns {string}
 */
export function fmtTokens(n) {
  if (n === null || n === undefined) return '--';
  if (n < 1000) return n.toString();
  if (n < 1000000) return (n / 1000).toFixed(1) + 'K';
  return (n / 1000000).toFixed(2) + 'M';
}

/**
 * Copy text to the system clipboard.
 * @param {string} text
 * @returns {Promise<boolean>} true if successful
 */
export async function copyToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * DOM helper -- create an element with attributes and children.
 *
 * Attribute keys:
 *   - 'className' sets elem.className
 *   - 'textContent' sets elem.textContent
 *   - 'on...' keys (e.g. 'onClick') add event listeners
 *   - All other keys are set via setAttribute
 *
 * @param {string} tag - HTML tag name
 * @param {object} [attrs={}] - Attributes / properties
 * @param {(string|HTMLElement)[]} [children=[]] - Child nodes
 * @returns {HTMLElement}
 */
export function el(tag, attrs = {}, children = []) {
  const elem = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    if (key === 'className') elem.className = val;
    else if (key === 'textContent') elem.textContent = val;
    else if (key.startsWith('on')) elem.addEventListener(key.slice(2).toLowerCase(), val);
    else elem.setAttribute(key, val);
  }
  for (const child of children) {
    if (typeof child === 'string') elem.appendChild(document.createTextNode(child));
    else if (child) elem.appendChild(child);
  }
  return elem;
}

/**
 * Determine status level based on a value and a threshold object.
 * Returns 'crit', 'warn', or 'ok'.
 *
 * @param {number|null|undefined} value
 * @param {{ warn: number, crit: number }|null|undefined} threshold
 * @returns {'ok'|'warn'|'crit'}
 */
export function getStatus(value, threshold) {
  if (!threshold || value === null || value === undefined) return 'ok';
  if (value >= threshold.crit) return 'crit';
  if (value >= threshold.warn) return 'warn';
  return 'ok';
}

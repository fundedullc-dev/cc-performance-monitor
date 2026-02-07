/**
 * Model pricing and cost calculation for Claude Code usage.
 *
 * All prices are expressed in USD per million tokens.
 * Cost outputs are in USD as raw numbers.
 */

/** Per-million-token pricing for each supported Claude model. */
export const PRICING = {
  'claude-opus-4-6': {
    input: 15,
    output: 75,
    cacheWrite: 18.75,
    cacheRead: 1.5,
  },
  'claude-opus-4-5': {
    input: 15,
    output: 75,
    cacheWrite: 18.75,
    cacheRead: 1.5,
  },
  'claude-sonnet-4-5': {
    input: 3,
    output: 15,
    cacheWrite: 3.75,
    cacheRead: 0.3,
  },
  'claude-haiku-4-5': {
    input: 0.8,
    output: 4,
    cacheWrite: 1.0,
    cacheRead: 0.08,
  },
};

const DATE_SUFFIX_RE = /-\d{8}$/;

/**
 * Strip a trailing `-YYYYMMDD` date suffix from a model identifier.
 *
 * @param {string} modelId - Raw model ID (e.g. "claude-sonnet-4-5-20250929").
 * @returns {string} Normalised model name without the date suffix.
 */
export function normalizeModel(modelId) {
  return modelId.replace(DATE_SUFFIX_RE, '');
}

const PER_MILLION = 1_000_000;

/** Track which unknown models we've already warned about. */
const warnedModels = new Set();

/**
 * Calculate the dollar cost for a single API call.
 *
 * @param {{ input_tokens: number, output_tokens: number, cache_creation_input_tokens: number, cache_read_input_tokens: number }} usage
 *   Token counts reported by the API.
 * @param {string} modelId
 *   Model identifier, with or without a date suffix.
 * @returns {{ inputCost: number, outputCost: number, cacheWriteCost: number, cacheReadCost: number, totalCost: number }}
 *   Breakdown and total cost in USD.
 */
export function calculateCost(usage, modelId) {
  const normalized = normalizeModel(modelId);
  let rates = PRICING[normalized];

  if (!rates) {
    if (!warnedModels.has(normalized)) {
      warnedModels.add(normalized);
      console.warn(
        `Unknown model "${modelId}" (normalised: "${normalized}"). Falling back to claude-sonnet-4-5 pricing.`,
      );
    }
    rates = PRICING['claude-sonnet-4-5'];
  }

  const inputCost = ((usage.input_tokens ?? 0) / PER_MILLION) * rates.input;
  const outputCost = ((usage.output_tokens ?? 0) / PER_MILLION) * rates.output;
  const cacheWriteCost =
    ((usage.cache_creation_input_tokens ?? 0) / PER_MILLION) * rates.cacheWrite;
  const cacheReadCost =
    ((usage.cache_read_input_tokens ?? 0) / PER_MILLION) * rates.cacheRead;

  return {
    inputCost,
    outputCost,
    cacheWriteCost,
    cacheReadCost,
    totalCost: inputCost + outputCost + cacheWriteCost + cacheReadCost,
  };
}

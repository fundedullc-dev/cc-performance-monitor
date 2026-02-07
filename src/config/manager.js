/**
 * Configuration manager for cc-performance-monitor.
 *
 * Loads user overrides from %APPDATA%\cc-performance-monitor\config.json,
 * deep-merges them over DEFAULTS, and watches for live changes via chokidar.
 *
 * Exports:
 *   loadConfig()          - Reads config.json (if present), merges over defaults,
 *                           starts the file watcher, and returns the merged config.
 *   getConfig()           - Returns the current cached merged config synchronously.
 *   onConfigChange(cb)    - Registers a listener invoked with the new merged config
 *                           whenever config.json changes on disk.
 */

import fs from "node:fs";
import path from "node:path";
import chokidar from "chokidar";
import { getDataDir } from "../utils/paths.js";
import { DEFAULTS } from "./defaults.js";

// ---------------------------------------------------------------------------
// Internal state
// ---------------------------------------------------------------------------

/** @type {object} Current merged configuration */
let currentConfig = structuredClone(DEFAULTS);

/** @type {Array<(config: object) => void>} Registered change listeners */
const listeners = [];

/** @type {chokidar.FSWatcher | null} Active file watcher */
let watcher = null;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Recursively deep-merge `source` into `target`.
 * Only plain objects are merged; arrays and primitives in source overwrite target.
 *
 * @param {object} target - Base object (mutated in place).
 * @param {object} source - Overrides to apply.
 * @returns {object} The mutated target.
 */
function deepMerge(target, source) {
  for (const key of Object.keys(source)) {
    const srcVal = source[key];
    const tgtVal = target[key];

    if (
      srcVal !== null &&
      typeof srcVal === "object" &&
      !Array.isArray(srcVal) &&
      tgtVal !== null &&
      typeof tgtVal === "object" &&
      !Array.isArray(tgtVal)
    ) {
      deepMerge(tgtVal, srcVal);
    } else {
      target[key] = srcVal;
    }
  }
  return target;
}

/**
 * Resolve the full path to the user config file.
 *
 * @returns {string} Absolute path to config.json inside the data directory.
 */
function configFilePath() {
  return path.join(getDataDir(), "config.json");
}

/**
 * Read and parse config.json from disk.
 * Returns an empty object when the file is missing or unparseable,
 * so callers always get a safe merge source.
 *
 * @returns {object} Parsed user overrides, or `{}` on any failure.
 */
function readUserConfig() {
  const filePath = configFilePath();
  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    return JSON.parse(raw);
  } catch (err) {
    if (err.code !== "ENOENT") {
      // Log unexpected errors (permission issues, malformed JSON, etc.)
      // but never crash -- fall back to defaults.
      console.warn(
        `[config/manager] Could not read ${filePath}: ${err.message}`,
      );
    }
    return {};
  }
}

/**
 * Rebuild `currentConfig` from DEFAULTS + user overrides and notify listeners.
 */
function rebuildConfig() {
  const merged = structuredClone(DEFAULTS);
  const userOverrides = readUserConfig();
  deepMerge(merged, userOverrides);
  currentConfig = merged;
}

/**
 * Notify all registered listeners with a defensive clone of the current config.
 */
function notifyListeners() {
  const snapshot = structuredClone(currentConfig);
  for (const cb of listeners) {
    try {
      cb(snapshot);
    } catch (err) {
      console.error("[config/manager] Listener threw:", err);
    }
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Load (or reload) configuration from disk and start watching for changes.
 *
 * Safe to call multiple times -- subsequent calls re-read the file and
 * replace the existing watcher.
 *
 * @returns {object} The current merged configuration.
 */
export function loadConfig() {
  rebuildConfig();

  // Tear down any previous watcher before creating a new one.
  if (watcher) {
    watcher.close();
    watcher = null;
  }

  const filePath = configFilePath();
  const dir = path.dirname(filePath);

  // Ensure the data directory exists so chokidar can watch it even when
  // config.json hasn't been created yet.
  fs.mkdirSync(dir, { recursive: true });

  watcher = chokidar.watch(filePath, {
    persistent: false, // Don't keep the process alive just for config watching
    ignoreInitial: true,
    awaitWriteFinish: {
      stabilityThreshold: 300,
      pollInterval: 100,
    },
  });

  watcher.on("change", () => {
    rebuildConfig();
    notifyListeners();
  });

  // If the file is created after we started watching (user adds config.json)
  watcher.on("add", () => {
    rebuildConfig();
    notifyListeners();
  });

  return structuredClone(currentConfig);
}

/**
 * Return the current cached configuration synchronously.
 * If `loadConfig()` has not been called yet, returns a clone of DEFAULTS.
 *
 * @returns {object} Current merged configuration.
 */
export function getConfig() {
  return structuredClone(currentConfig);
}

/**
 * Register a callback that fires whenever the on-disk config changes.
 *
 * @param {(config: object) => void} callback - Receives the new merged config.
 */
export function onConfigChange(callback) {
  if (typeof callback !== "function") {
    throw new TypeError("onConfigChange expects a function");
  }
  listeners.push(callback);
}

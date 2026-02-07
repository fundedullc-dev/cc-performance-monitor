// state-store.js -- Central state container with event emitter for the dashboard
// Browser ES module, no Node.js dependencies

/**
 * Creates a reactive state store for the dashboard.
 * Holds metrics snapshots, project scan results, and configuration.
 * Emits typed events when state changes so panels can react.
 *
 * @returns {{ update, get, on }}
 */
export function createStore() {
  const state = {
    metrics: null,           // Latest collector snapshot
    metricsHistory: [],      // Last N snapshots for charting (capped at 360 = 30min at 5s interval)
    projects: null,          // Latest parser scan result
    config: null,            // Current config object
    thresholds: null,        // Thresholds extracted from config
  };

  const MAX_HISTORY = 360;
  const listeners = {};      // event -> [callback]

  function emit(event, data) {
    for (const cb of (listeners[event] || [])) {
      try {
        cb(data);
      } catch (e) {
        console.error('Store listener error', e);
      }
    }
  }

  return {
    /**
     * Update a state slice and notify listeners.
     * @param {'metrics'|'projects'|'config'} type - State slice to update
     * @param {*} data - New data for the slice
     */
    update(type, data) {
      if (type === 'metrics' && data) {
        state.metrics = data;
        state.metricsHistory.push(data);
        if (state.metricsHistory.length > MAX_HISTORY) state.metricsHistory.shift();
        emit('metrics', data);
      } else if (type === 'projects' && data) {
        state.projects = data;
        emit('projects', data);
      } else if (type === 'config' && data) {
        state.config = data;
        state.thresholds = data.thresholds || null;
        emit('config', data);
      }
    },

    /**
     * Read a state value by key.
     * @param {'metrics'|'metricsHistory'|'projects'|'config'|'thresholds'} key
     * @returns {*}
     */
    get(key) {
      return state[key];
    },

    /**
     * Subscribe to state change events.
     * @param {'metrics'|'projects'|'config'} event
     * @param {function} cb - Callback receiving the new data
     */
    on(event, cb) {
      if (!listeners[event]) listeners[event] = [];
      listeners[event].push(cb);
    },
  };
}

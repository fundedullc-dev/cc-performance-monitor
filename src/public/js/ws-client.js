// ws-client.js -- WebSocket client with auto-reconnect
// Browser ES module, no Node.js dependencies

/**
 * Creates a WebSocket client that automatically reconnects on disconnect.
 * Uses exponential backoff (1s initial, 1.5x multiplier, 30s max).
 *
 * @param {string} url - WebSocket URL (ws:// or wss://)
 * @returns {{ on, onStatus, send, getStatus }}
 */
export function createWsClient(url) {
  let ws = null;
  let listeners = {};    // type -> [callback]
  let reconnectDelay = 1000;
  let maxDelay = 30000;
  let status = 'disconnected';
  let statusListeners = [];

  function connect() {
    status = 'connecting';
    notifyStatus();
    ws = new WebSocket(url);

    ws.onopen = () => {
      status = 'connected';
      reconnectDelay = 1000;
      notifyStatus();
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        const cbs = listeners[msg.type] || [];
        for (const cb of cbs) cb(msg.data, msg);
      } catch (e) {
        console.error('WS parse error', e);
      }
    };

    ws.onclose = () => {
      status = 'disconnected';
      notifyStatus();
      scheduleReconnect();
    };

    // onclose fires after onerror, so no action needed here
    ws.onerror = () => {};
  }

  function scheduleReconnect() {
    setTimeout(() => {
      reconnectDelay = Math.min(reconnectDelay * 1.5, maxDelay);
      connect();
    }, reconnectDelay);
  }

  function notifyStatus() {
    for (const cb of statusListeners) cb(status);
  }

  connect();

  return {
    /**
     * Register a handler for a specific message type.
     * @param {string} type - Message type field to match
     * @param {function} cb - Callback receiving (data, fullMessage)
     */
    on(type, cb) {
      if (!listeners[type]) listeners[type] = [];
      listeners[type].push(cb);
    },

    /**
     * Register a handler for connection status changes.
     * Immediately invoked with current status.
     * @param {function} cb - Callback receiving status string
     */
    onStatus(cb) {
      statusListeners.push(cb);
      cb(status);
    },

    /**
     * Send a JSON-serializable message if the connection is open.
     * @param {*} data - Data to JSON.stringify and send
     */
    send(data) {
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data));
    },

    /**
     * @returns {'connected'|'connecting'|'disconnected'}
     */
    getStatus() {
      return status;
    },
  };
}

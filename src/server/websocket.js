/**
 * WebSocket server for real-time metric streaming.
 *
 * Attaches a WebSocket server to an existing HTTP server and provides
 * a broadcast interface for pushing metric updates to all connected
 * dashboard clients.
 *
 * @module server/websocket
 */

import { WebSocketServer } from 'ws';
import { createLogger } from '../utils/logger.js';

const log = createLogger('websocket');

/**
 * Creates a WebSocket server attached to the given HTTP server.
 *
 * @param {import('http').Server} httpServer - The HTTP server to attach to.
 * @returns {{ broadcast: (type: string, data: any) => void, getClientCount: () => number }}
 *   broadcast(type, data) — sends a typed message to all connected clients.
 *   getClientCount() — returns the number of currently connected clients.
 */
export function createWebSocketServer(httpServer) {
  const wss = new WebSocketServer({ server: httpServer });

  wss.on('connection', (ws, req) => {
    const remoteAddr = req.socket.remoteAddress || 'unknown';
    log.info('Client connected', { remoteAddr, clients: wss.clients.size });

    ws.on('error', (err) => {
      log.error('Client error', { remoteAddr, error: err.message });
    });

    ws.on('close', (code, reason) => {
      log.info('Client disconnected', {
        remoteAddr,
        code,
        reason: reason.toString(),
        clients: wss.clients.size,
      });
    });
  });

  wss.on('error', (err) => {
    log.error('WebSocket server error', { error: err.message });
  });

  return {
    /**
     * Broadcasts a typed message to all connected clients with readyState OPEN.
     * Messages that fail to send to individual clients are logged and skipped.
     *
     * @param {string} type - Message type identifier (e.g. 'metrics', 'projects').
     * @param {any} data - Payload to include in the message.
     */
    broadcast(type, data) {
      const message = JSON.stringify({
        type,
        data,
        ts: new Date().toISOString(),
      });

      for (const client of wss.clients) {
        if (client.readyState === client.OPEN) {
          try {
            client.send(message);
          } catch (err) {
            log.error('Failed to send to client', { error: err.message });
          }
        }
      }
    },

    /**
     * Returns the number of currently connected WebSocket clients.
     *
     * @returns {number}
     */
    getClientCount() {
      return wss.clients.size;
    },
  };
}

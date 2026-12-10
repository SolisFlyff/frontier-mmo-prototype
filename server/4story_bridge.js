'use strict';

const http = require('node:http');
const net = require('node:net');
const { WebSocket, WebSocketServer } = require('ws');

// The encrypted client protocol leaves the inclusive 16-bit size in cleartext.
const HEADER_SIZE = 16;
const MAX_PACKET = 65535;
const MAX_BUFFER = 4 * MAX_PACKET;
const MAX_CONNECTIONS = 32;
const ROUTES = new Map([['/4story/login', 4816], ['/4story/map', 5816]]);

function createBridge({ origin, routes = ROUTES } = {}) {
  const server = http.createServer((request, response) => {
    if (request.url !== '/health') {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ transport: 'ready', sessions: wss.clients.size }));
  });
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PACKET, perMessageDeflate: false });
  server.on('upgrade', (request, socket, head) => {
    const port = routes.get(request.url);
    if (!port || (request.headers.origin && request.headers.origin !== origin) ||
        wss.clients.size >= MAX_CONNECTIONS) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      return;
    }
    wss.handleUpgrade(request, socket, head, ws => relay(ws, port));
  });
  return { server, wss };
}

function relay(ws, port) {
  const tcp = net.createConnection({ host: '127.0.0.1', port });
  let pending = Buffer.alloc(0);
  let closed = false;
  function close(code, reason) {
    if (closed) return;
    closed = true;
    tcp.destroy();
    if (ws.readyState === WebSocket.OPEN) ws.close(code, reason);
  }
  tcp.setNoDelay(true);
  tcp.setTimeout(90_000, () => close(1001, 'upstream idle'));
  tcp.on('error', () => close(1011, 'upstream unavailable'));
  tcp.on('close', () => close(1001, 'upstream closed'));
  ws.on('close', () => close(1000, 'client closed'));
  ws.on('error', () => close(1011, 'websocket error'));
  ws.on('message', (packet, binary) => {
    if (closed) return;
    if (!binary || packet.length < HEADER_SIZE || packet.readUInt16LE() !== packet.length) {
      close(1002, 'expected one complete 4Story packet');
      return;
    }
    if (tcp.writableLength + packet.length > MAX_BUFFER) {
      close(1013, 'upstream backpressure');
      return;
    }
    tcp.write(packet);
  });
  tcp.on('data', chunk => {
    if (closed) return;
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= 2) {
      const size = pending.readUInt16LE();
      if (size < HEADER_SIZE) {
        close(1002, 'invalid upstream packet length');
        return;
      }
      if (pending.length < size) return;
      if (ws.readyState !== WebSocket.OPEN || ws.bufferedAmount + size > MAX_BUFFER) {
        close(1013, 'websocket backpressure');
        return;
      }
      ws.send(pending.subarray(0, size), { binary: true }, error => {
        if (error) close(1011, 'websocket send failed');
      });
      pending = pending.subarray(size);
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.STORY_BRIDGE_PORT || 8186);
  const origin = process.env.STORY_BRIDGE_ORIGIN || 'http://localhost:8080';
  const { server } = createBridge({ origin });
  server.listen(port, '127.0.0.1', () => console.log('4Story WebSocket transport listening', port, origin));
}

module.exports = { createBridge };


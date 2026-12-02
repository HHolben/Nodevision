// Nodevision/ApplicationSystem/server/middleware/hardwareEndpointMounted.test.mjs
// This module tests mounted hardware route security using in-memory HTTP streams without network sockets or hardware access.

import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { Duplex } from 'node:stream';
import { IncomingMessage, ServerResponse } from 'node:http';
import { installHardwareEndpointGuards } from './hardwareEndpointGuard.mjs';
import { arduinoSketchGuard, arduinoLibraryNameGuard } from './arduinoSketchGuard.mjs';
import createArduinoFlashRouter from '../../routes/api/arduinoFlashRoutes.js';
import createSerialRouter from '../../routes/api/serial.js';
import legacyUpload from '../../routes/arduinoUpload.js';

function application(counter) {
  const app = express();
  app.use((req, res, next) => { if (req.headers['x-test-auth'] === 'yes') req.identity = { id: 'test' }; next(); });
  installHardwareEndpointGuards(app);
  app.use('/api', (req, res) => { counter.calls++; res.status(204).end(); });
  return app;
}

function invoke(app, method, url, headers = {}) {
  return new Promise((resolve, reject) => {
    let output = '';
    const socket = new Duplex({ read() {}, write(chunk, encoding, done) { output += chunk.toString(); done(); } });
    const req = new IncomingMessage(socket);
    req.method = method; req.url = url; req.headers = { host: 'localhost:3000', 'content-length': '2', ...headers };
    const res = new ServerResponse(req); res.assignSocket(socket);
    res.on('finish', () => resolve({ status: res.statusCode, output }));
    res.on('error', reject);
    app.handle(req, res);
    req.push('{}'); req.push(null);
  });
}

test('mounted hardware routes reject unauthenticated, cross-origin, and form requests before handlers', async () => {
  const counter = { calls: 0 }; const app = application(counter);
  for (const url of ['/api/arduino-flash/upload', '/api/arduino-flash/serial/write', '/api/send-serial-command', '/api/serial-status', '/api/upload-arduino']) {
    assert.equal((await invoke(app, 'POST', url, { 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' })).status, 401);
    assert.equal((await invoke(app, 'POST', url, { 'x-test-auth': 'yes', origin: 'https://evil.example', 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' })).status, 403);
  }
  assert.equal((await invoke(app, 'POST', '/api/send-serial-command', { 'x-test-auth': 'yes', 'sec-fetch-site': 'same-origin', 'content-type': 'text/plain' })).status, 415);
  assert.equal((await invoke(app, 'GET', '/api/serial-status', { 'x-test-auth': 'yes' })).status, 403);
  assert.equal(counter.calls, 0);
});

test('same-origin JSON reaches the mounted handler but obsolete upload is disabled for every method', async () => {
  const counter = { calls: 0 }; const app = application(counter);
  const headers = { 'x-test-auth': 'yes', 'sec-fetch-site': 'same-origin', origin: 'http://localhost:3000', 'content-type': 'application/json' };
  assert.equal((await invoke(app, 'POST', '/api/arduino-flash/serial/write', headers)).status, 204);
  for (const method of ['GET', 'POST', 'PUT', 'DELETE']) assert.equal((await invoke(app, method, '/api/upload-arduino', headers)).status, 410);
  assert.equal(counter.calls, 1);
});


test('actual Arduino and serial routers remain behind the mounted guards', async () => {
  const app = express();
  const ctx = { notebookDir: '/tmp' };
  app.use((req, res, next) => { req.body = { name: req.headers['x-test-library'] }; next(); });
  app.use((req, res, next) => { if (req.headers['x-test-auth'] === 'yes') req.identity = { id: 'test' }; next(); });
  installHardwareEndpointGuards(app);
  app.use(['/api/arduino-flash/verify', '/api/arduino-flash/upload'], arduinoSketchGuard(ctx.notebookDir));
  app.use('/api/arduino-flash/libraries/install', arduinoLibraryNameGuard);
  app.use('/api', createArduinoFlashRouter(ctx));
  app.use('/api', createSerialRouter(ctx));
  app.use('/api', legacyUpload);
  const same = { 'x-test-auth': 'yes', 'sec-fetch-site': 'same-origin', origin: 'http://localhost:3000', 'content-type': 'application/json' };
  assert.equal((await invoke(app, 'POST', '/api/arduino-flash/upload', { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' })).status, 401);
  assert.equal((await invoke(app, 'POST', '/api/send-serial-command', { ...same, origin: 'https://other.example', 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await invoke(app, 'POST', '/api/arduino-flash/upload', same)).status, 400);
  assert.equal((await invoke(app, 'POST', '/api/arduino-flash/libraries/install', { ...same, 'x-test-library': '--help' })).status, 400);
  assert.equal((await invoke(app, 'POST', '/api/upload-arduino', same)).status, 410);
});

test('same-site, null-origin, mixed-case aliases and unexpected methods cannot bypass guards', async () => {
  const counter = { calls: 0 }; const app = application(counter);
  const base = { 'x-test-auth': 'yes', 'content-type': 'application/json' };
  assert.equal((await invoke(app, 'GET', '/api/ARDUINO-FLASH/ports', { ...base, 'sec-fetch-site': 'same-site' })).status, 403);
  assert.equal((await invoke(app, 'PATCH', '/api/send-serial-command', { ...base, origin: 'null' })).status, 403);
  assert.equal((await invoke(app, 'DELETE', '/api/upload-arduino/', { ...base, origin: 'https://evil.test' })).status, 403);
  assert.equal(counter.calls, 0);
});

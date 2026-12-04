// Run actual WAV panel modules in Chromium against synthetic in-memory notebook files and a temporary loopback server.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { fixtures } from './wav-w4a-fixtures.mjs';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicRoot = path.join(repo, 'ApplicationSystem/public'), files = fixtures();
files.set('can.csv', Buffer.from('Time(us),CAN-H(V),CAN-L(V)\n-1,2.5,2.5\n0,3.5,1.5\n1,2.5,2.5\n'));
files.set('single.csv', Buffer.from('2.5\n3.5\n2.5\n'));
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-w4a-'));
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/') { res.setHeader('Content-Type', 'text/html'); return res.end('<!doctype html><title>W4-A isolated panel harness</title>'); }
    if (url.pathname === '/test-audio' && req.method === 'POST') { const chunks = []; for await (const chunk of req) chunks.push(chunk); files.set('generated.webm', Buffer.concat(chunks)); return res.end('ok'); }
    if (url.pathname === '/api/save' && req.method === 'POST') {
      let body = ''; for await (const chunk of req) body += chunk; const data = JSON.parse(body);
      if (!files.has(data.path) || data.encoding !== 'base64') throw Error('Invalid isolated save');
      const current = createHash('sha256').update(files.get(data.path)).digest('hex');
      if (data.expectedSha256 !== undefined && data.expectedSha256 !== current) { res.statusCode = 409; res.setHeader('Content-Type', 'application/json'); return res.end('{"code":"REVISION_CONFLICT"}'); }
      const next = Buffer.from(data.content, 'base64'); files.set(data.path, next); res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ success: true, revision: createHash('sha256').update(next).digest('hex') }));
    }
    if (url.pathname.startsWith('/Notebook/')) { const name = decodeURIComponent(url.pathname.slice(10)); const data = files.get(name); if (name === 'slow.wav') await new Promise(resolve => setTimeout(resolve, 600)); if (!data) { res.statusCode = 404; return res.end(); } res.setHeader('Content-Type', 'audio/wav'); res.setHeader('Accept-Ranges', 'bytes'); const match = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''); if (match) { const start = Number(match[1]), end = Math.min(match[2] ? Number(match[2]) : data.length - 1, data.length - 1); res.statusCode = 206; res.setHeader('Content-Range', `bytes ${start}-${end}/${data.length}`); return res.end(data.subarray(start, end + 1)); } return res.end(data); }
    const target = path.resolve(publicRoot, '.' + decodeURIComponent(url.pathname));
    if (!target.startsWith(publicRoot + path.sep)) throw Error('Invalid asset path');
    const data = await fs.readFile(target); res.setHeader('Content-Type', /\.(mjs|js)$/.test(target) ? 'text/javascript' : 'application/octet-stream'); res.end(data);
  } catch { res.statusCode = 404; res.end(); }
});
let browser;
try {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = spawn(process.env.CHROMIUM || 'chromium', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--remote-debugging-port=0', `--user-data-dir=${temp}`, origin], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output = ''; const timer = setTimeout(() => reject(Error('Chromium endpoint timeout')), 20000); browser.stderr.on('data', chunk => { output += chunk; const found = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (found) { clearTimeout(timer); resolve(found[1]); } }); browser.on('exit', code => { clearTimeout(timer); reject(Error(`Chromium exited ${code}: ${output.slice(-1000)}`)); }); });
  const ws = new WebSocket(endpoint); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0; const pending = new Map(); ws.onmessage = event => { const message = JSON.parse(event.data); if (message.id && pending.has(message.id)) { const p = pending.get(message.id); pending.delete(message.id); message.error ? p.reject(Error(message.error.message)) : p.resolve(message.result); } };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page'); const { sessionId } = await call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  await call('Page.navigate', { url: origin }, sessionId);
  for (let i = 0; i < 100; i++) { const state = await call('Runtime.evaluate', { expression: "document.readyState === 'complete' && location.origin !== 'null'", returnByValue: true }, sessionId); if (state.result.value) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  const expression = await fs.readFile(new URL('./wav-w4a-browser-case.mjs', import.meta.url), 'utf8');
  const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  console.log(JSON.stringify(result.result.value, null, 2));
  const microphoneCase = await fs.readFile(new URL('./wav-rec4-browser-case.mjs', import.meta.url), 'utf8');
  const microphoneResult = await call('Runtime.evaluate', { expression: microphoneCase, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
  if (microphoneResult.exceptionDetails) throw Error(microphoneResult.exceptionDetails.exception?.description || microphoneResult.exceptionDetails.text);
  console.log(JSON.stringify(microphoneResult.result.value, null, 2));
  const authorityCase = await fs.readFile(new URL('./wav-rec5-authority-case.mjs', import.meta.url), 'utf8');
  const authorityResult = await call('Runtime.evaluate', { expression: authorityCase, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
  if (authorityResult.exceptionDetails) throw Error(authorityResult.exceptionDetails.exception?.description || authorityResult.exceptionDetails.text);
  console.log(JSON.stringify(authorityResult.result.value, null, 2)); ws.close();
} finally {
  browser?.kill(); if (server.listening) await new Promise(resolve => server.close(resolve));
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

// Nodevision/scripts/test-midi-m22-browser.mjs
// This script runs a disposable authenticated Chromium check of long-score editor and viewer navigation without changing the user's Notebook or earlier artifacts.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { longScoreFixture } from './midi-m22-fixtures.mjs';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = await fs.mkdtemp('/tmp/nv-midi-m22-'); process.env.NODEVISION_ROOT = temp;
let server, browser;
try {
await fs.mkdir(path.join(temp, 'Notebook'), { recursive: true });
const measures = Number(process.env.NV_MIDI_M22_MEASURES || 32);
if (!Number.isSafeInteger(measures) || measures < 8) throw Error('Fixture size must be an integer of at least 8 measures.');
await fs.writeFile(path.join(temp, 'Notebook', 'long-score.mid'), Buffer.from(longScoreFixture(measures, 3)));
const { default: createApp } = await import('../ApplicationSystem/server.mjs');
const app = await createApp({ runtimeRoot: temp, applicationSystemRoot: path.join(repo, 'ApplicationSystem'), nodeModulesDir: path.join(repo, 'ApplicationSystem/node_modules'), host: '127.0.0.1', port: 0 });
server = http.createServer(app);
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
browser = spawn('chromium', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required', '--window-size=1200,900', '--remote-debugging-port=0', `--user-data-dir=${path.join(temp, 'browser')}`, `http://127.0.0.1:${server.address().port}/`], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output = ''; const timer = setTimeout(() => reject(Error('Chromium endpoint timeout')), 20000); browser.stderr.on('data', data => { output += data; const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timer); resolve(match[1]); } }); browser.on('exit', () => reject(Error('Chromium exited'))); });
  const ws = new WebSocket(endpoint); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0; const pending = new Map();
  ws.onmessage = event => { const message = JSON.parse(event.data), entry = pending.get(message.id); if (!entry) return; pending.delete(message.id); message.error ? entry.reject(Error(message.error.message)) : entry.resolve(message.result); };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page');
  const { sessionId } = await call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` }, sessionId);
  for (let i = 0; i < 200; i++) { const result = await call('Runtime.evaluate', { expression: "location.origin !== 'null' && document.readyState === 'complete'", returnByValue: true }, sessionId); if (result.result?.value) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  const expression = await fs.readFile(new URL('./midi-m22-browser.mjs', import.meta.url), 'utf8');
  const result = await Promise.race([call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId), new Promise((_, reject) => { const timer = setTimeout(() => reject(Error('Long-score browser check timed out')), 90000); timer.unref(); })]);
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  const screenshot = await call('Page.captureScreenshot', {}, sessionId);
  await fs.writeFile(`/tmp/nodevision-midi-m22-${measures}-workspace.png`, Buffer.from(screenshot.data, 'base64'));
  console.log('NV_MIDI_M22_BROWSER ' + JSON.stringify(result.result.value)); ws.close();
} finally {
  browser?.kill(); server?.closeAllConnections();
  if (server?.listening) await Promise.race([new Promise(resolve => server.close(resolve)), new Promise(resolve => setTimeout(resolve, 2000))]);
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

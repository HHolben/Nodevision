// Nodevision/scripts/inst-021-p2a-real-browser.mjs
// Run passive real-device discovery through a disposable ordinary workspace.
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stopBrowser } from './r1/stop-browser.mjs';

const repo = resolve(fileURLToPath(new URL('..', import.meta.url))), temp = await mkdtemp('/tmp/nv-p2a-browser-');
process.env.NODEVISION_ROOT = temp; let server, browser, ws;
try {
  await mkdir(join(temp, 'Notebook'));
  const { default: createApp } = await import('../ApplicationSystem/server.mjs');
  const app = await createApp({ runtimeRoot: temp, applicationSystemRoot: join(repo, 'ApplicationSystem'), nodeModulesDir: join(repo, 'ApplicationSystem/node_modules'), host: '127.0.0.1', port: 0 });
  server = createServer(app); await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  browser = spawn('/usr/bin/chromium', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--remote-debugging-port=0', `--user-data-dir=${temp}/browser`, `http://127.0.0.1:${server.address().port}/`], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output = ''; const timer = setTimeout(() => reject(Error('Chromium startup timed out.')), 20000); browser.stderr.on('data', data => { output += data; const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timer); resolve(match[1]); } }); browser.once('exit', () => reject(Error('Chromium exited.'))); });
  ws = new WebSocket(endpoint); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0; const pending = new Map();
  ws.onmessage = event => { const message = JSON.parse(event.data), item = pending.get(message.id); if (item) { pending.delete(message.id); clearTimeout(item.timer); message.error ? item.reject(Error(message.error.message)) : item.resolve(message.result); } };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error(`${method} timed out.`)); }, 90000); pending.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page');
  const { sessionId } = await call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` }, sessionId);
  for (let i = 0; i < 200; i++) { const state = await call('Runtime.evaluate', { expression: "location.origin !== 'null' && document.readyState === 'complete'", returnByValue: true }, sessionId); if (state.result?.value) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  const expression = await readFile(new URL('./inst-021-p2a-real-browser-case.mjs', import.meta.url), 'utf8');
  const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  console.log('NV_P2A_REAL_BROWSER ' + JSON.stringify(result.result.value));
} finally {
  ws?.close(); await stopBrowser(browser);
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(temp, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
}

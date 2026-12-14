// Nodevision/scripts/inst-021-p2b-origin-boundary.mjs
// Demonstrate browser origin permission sharing with a disposable fake microphone.
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stopBrowser } from './r1/stop-browser.mjs';

const repo = resolve(fileURLToPath(new URL('..', import.meta.url))), temp = await mkdtemp('/tmp/nv-p2b-origin-');
process.env.NODEVISION_ROOT = temp; let server, browser, ws;
try {
  await mkdir(join(temp, 'Notebook'));
  await writeFile(join(temp, 'Notebook', 'p2b-authored.mjs'), `export async function probe() { const stream = await navigator.mediaDevices.getUserMedia({audio:true}); const tracks = stream.getTracks(); const fake = tracks.every(track => /fake/i.test(track.label)); tracks.forEach(track => track.stop()); return {fake, stopped: tracks.every(track => track.readyState === 'ended')}; }`);
  const { default: createApp } = await import('../ApplicationSystem/server.mjs');
  const app = await createApp({ runtimeRoot: temp, applicationSystemRoot: join(repo, 'ApplicationSystem'), nodeModulesDir: join(repo, 'ApplicationSystem/node_modules'), host: '127.0.0.1', port: 0 });
  server = createServer(app); await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = spawn('/usr/bin/chromium', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--use-fake-device-for-media-stream', '--remote-debugging-port=0', `--user-data-dir=${temp}/browser`, `${origin}/`], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output = ''; const timer = setTimeout(() => reject(Error('Chromium startup timed out.')), 20000); browser.stderr.on('data', data => { output += data; const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timer); resolve(match[1]); } }); browser.once('exit', () => reject(Error('Chromium exited.'))); });
  ws = new WebSocket(endpoint); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0; const pending = new Map();
  ws.onmessage = event => { const message = JSON.parse(event.data), item = pending.get(message.id); if (item) { pending.delete(message.id); clearTimeout(item.timer); message.error ? item.reject(Error(message.error.message)) : item.resolve(message.result); } };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error(`${method} timed out.`)); }, 30000); pending.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page');
  const { sessionId } = await call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  await call('Page.navigate', { url: `${origin}/` }, sessionId);
  for (let i = 0; i < 200; i++) { try { const state = await call('Runtime.evaluate', { expression: "location.origin !== 'null' && document.readyState === 'complete'", returnByValue: true }, sessionId); if (state.result?.value) break; } catch { /* The navigation can replace the execution context. */ } await new Promise(resolve => setTimeout(resolve, 50)); }
  await call('Browser.setPermission', { permission: { name: 'microphone' }, setting: 'granted', origin });
  const expression = `(async()=>{for(let i=0;i<400&&!document.querySelector('#login-form');i++)await new Promise(r=>setTimeout(r,25));const f=document.querySelector('#login-form');f.elements.username.value='admin';f.elements.password.value='admin';f.requestSubmit();for(let i=0;i<400&&document.querySelector('#app-shell')?.classList.contains('hidden');i++)await new Promise(r=>setTimeout(r,25));const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput');if(!devices.length||devices.some(d=>!/fake/i.test(d.label)))throw Error('Expected only Chromium fake inputs; physical capture is prohibited.');const authored=await import('/Notebook/p2b-authored.mjs');return {sameOriginImport:true,...await authored.probe()};})()`;
  const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  if (!result.result.value?.fake || !result.result.value?.stopped) throw Error('Fake device or track cleanup was not confirmed.');
  console.log('NV_P2B_ORIGIN_BOUNDARY ' + JSON.stringify(result.result.value));
} finally {
  ws?.close(); await stopBrowser(browser);
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(temp, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
}

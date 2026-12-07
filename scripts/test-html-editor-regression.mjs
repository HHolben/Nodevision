// Nodevision/scripts/test-html-editor-regression.mjs
// This script exercises the production graphical HTML editor in a disposable authenticated workspace with sandboxed Chromium.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = await fs.mkdtemp('/tmp/nv-html-editor-');
process.env.NODEVISION_ROOT = temp;
let browser, server, ws;
try {
  const notebook = path.join(temp, 'Notebook'); await fs.mkdir(notebook);
  const fixture = '<!doctype html><html><head><title>Fixture</title><style>.fixture-color{color:rgb(13,77,141)}</style></head><body><h1 class="fixture-color">Visible heading</h1><p>First <strong>nested text</strong> remains visible.</p><img src="./picture.svg" alt="fixture image"><object data="./embedded.html"><p>Embedded fallback</p></object><div data-nv-midi-score="score.mid"></div><p>Last paragraph</p></body></html>';
  await fs.writeFile(path.join(notebook, 'fixture.html'), fixture);
  await fs.writeFile(path.join(notebook, 'blank.html'), '<!doctype html><html><head><title>Blank</title></head><body></body></html>');
  await fs.writeFile(path.join(notebook, 'second.html'), '<!doctype html><html><body><h1>Second document</h1></body></html>');
  if (process.env.NV_HTML_HYPERLINK_TEST === '1') {
    await fs.mkdir(path.join(notebook, 'links'));
    await fs.writeFile(path.join(notebook, 'links', 'index.html'), '<!doctype html><html><body><h1>Linked destination</h1></body></html>');
  }
  await fs.writeFile(path.join(notebook, 'picture.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="24"><rect width="32" height="24" fill="red"/></svg>');
  const { createCarolFixture } = await import('../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCarolFixture.mjs');
  await fs.writeFile(path.join(notebook, 'score.mid'), Buffer.from(createCarolFixture()));
  const { default: createApp } = await import('../ApplicationSystem/server.mjs');
  const app = await createApp({ runtimeRoot: temp, applicationSystemRoot: path.join(repo, 'ApplicationSystem'), nodeModulesDir: path.join(repo, 'ApplicationSystem/node_modules'), host: '127.0.0.1', port: 0 });
  server = http.createServer(app); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  browser = spawn('chromium', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1200,900', '--remote-debugging-port=0', `--user-data-dir=${temp}/browser`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output = ''; const timer = setTimeout(() => reject(Error('Chromium endpoint timeout')), 20000); browser.stderr.on('data', data => { output += data; const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timer); resolve(match[1]); } }); browser.on('exit', () => reject(Error('Chromium exited'))); });
  ws = new WebSocket(endpoint); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let seq = 0; const pending = new Map(), errors = [];
  ws.onmessage = event => { const message = JSON.parse(event.data); if (message.id && pending.has(message.id)) { const item = pending.get(message.id); pending.delete(message.id); message.error ? item.reject(Error(message.error.message)) : item.resolve(message.result); } else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text); else if (message.method === 'Runtime.consoleAPICalled' && message.params.args[0]?.value === '[R1 HTML]') console.log(message.params.args[1]?.value); };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++seq, timer = setTimeout(() => { pending.delete(id); reject(Error(`${method} timed out`)); }, params.awaitPromise ? 90000 : 20000); pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page');
  const { sessionId } = await call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  await call('Runtime.enable', {}, sessionId); await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` }, sessionId);
  for (let i = 0; i < 200; i++) { const state = await call('Runtime.evaluate', { expression: "location.origin !== 'null' && document.readyState === 'complete'", returnByValue: true }, sessionId); if (state.result?.value) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  const expression = await fs.readFile(new URL(process.env.NV_HTML_HYPERLINK_TEST === '1' ? './html-editor-hyperlink-browser.mjs' : './html-editor-regression-browser.mjs', import.meta.url), 'utf8');
  if (process.env.NV_HTML_VISUAL_PREFIX) await call('Runtime.evaluate', { expression:'window.__nvHtmlVisualCapture = true' }, sessionId);
  const evaluation = call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
  evaluation.catch(() => {});
  if (process.env.NV_HTML_VISUAL_PREFIX) for (const phase of ['full', 'isolated']) {
    let ready = false;
    for (let i = 0; i < 400 && !ready; i++) { const state = await call('Runtime.evaluate', { expression:`window.__nvHtmlVisualPhase === ${JSON.stringify(phase)}`, returnByValue:true }, sessionId); ready = Boolean(state.result?.value); if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
    if (!ready) throw Error(`HTML ${phase} visual capture timed out`);
    const shot = await call('Page.captureScreenshot', {}, sessionId); await fs.writeFile(`${process.env.NV_HTML_VISUAL_PREFIX}-${phase}.png`, Buffer.from(shot.data, 'base64'));
    await call('Runtime.evaluate', { expression:'window.__nvHtmlVisualResume()' }, sessionId);
  }
  const result = await evaluation;
  const screenshot = await call('Page.captureScreenshot', {}, sessionId); await fs.writeFile(path.join(temp, 'nodevision-html-editor-regression.png'), Buffer.from(screenshot.data, 'base64'));
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  console.log('NV_HTML_EDITOR_RESULT ' + JSON.stringify({ ...result.result.value, errors }));
} finally {
  ws?.close(); browser?.kill(); server?.closeAllConnections();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

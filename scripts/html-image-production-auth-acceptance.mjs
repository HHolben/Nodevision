// Nodevision/scripts/html-image-production-auth-acceptance.mjs
// Exercise image presentation, revocation and SVG isolation through the real login and application server.

import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { writeHtmlImageFixture } from './html-image-browser-fixture.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = await mkdtemp(path.join(os.tmpdir(), 'nv-html-production-auth-'));
process.env.NODEVISION_ROOT = root;
const lanOrigin=process.env.NV_HTML_TEST_LAN==='1';
let server, browser, socket;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
  const notebook = path.join(root, 'Notebook'); await mkdir(notebook, { recursive: true });
  const fixture = await writeHtmlImageFixture(notebook, { externalUrl: 'https://www.w3.org/Icons/w3c_48x48.png' });
  await writeFile(path.join(notebook, '__image-acceptance.mjs'), await readFile(new URL('./html-image-browser-page.mjs', import.meta.url)));
  await writeFile(path.join(notebook, '__resource-compatibility.mjs'), await readFile(new URL('./html-resource-compatibility-page.mjs', import.meta.url)));
  const { createCarolFixture } = await import('../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCarolFixture.mjs');
  await writeFile(path.join(notebook, 'notes/deep/score.mid'), Buffer.from(createCarolFixture()));
  const samples = 8000, wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) wav.writeInt16LE(Math.round(Math.sin(i * 2 * Math.PI * 440 / 8000) * 10000), 44 + i * 2);
  await writeFile(path.join(notebook, 'notes/deep/tone.wav'), wav);
  const { default: createApp } = await import('../ApplicationSystem/server.mjs');
  const app = await createApp({ runtimeRoot: root, applicationSystemRoot: path.join(repo, 'ApplicationSystem'), nodeModulesDir: path.join(repo, 'ApplicationSystem/node_modules'), host: '127.0.0.1', port: 0 });
  let svgRequests=0;
  server = http.createServer((req, res) => {
    if (req.url.startsWith('/__nv_svg_probe')) svgRequests++;
    if (req.url.startsWith('/api/html-image-content/')) res.on('finish', () => console.log('IMAGE_RESPONSE', res.statusCode, req.headers['sec-fetch-dest'] || '-', Boolean(req.headers.cookie)));
    app(req, res);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const denied = await fetch(`${base}/api/html-image-tickets`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ paths: ['notes/deep/same.png'] }) });
  if (denied.status !== 401) throw Error(`Unauthenticated authorization returned ${denied.status}.`);
  const profile = path.join(root, 'browser');
  browser = spawn(process.env.NV_CHROMIUM || '/usr/bin/chromium', ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required', '--host-resolver-rules=MAP nodevision.test 127.0.0.1', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  let port;
  for (let i = 0; i < 150; i++) { try { port = Number((await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break; } catch { await sleep(100); } }
  if (!port) throw Error('Chromium did not start.');
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(r => r.json());
  socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  let sequence = 0; const pending = new Map(), forbidden = [], responses = [];
  const cdp = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  socket.on('message', data => {
    const message = JSON.parse(data);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type==='error') console.log('BROWSER_ERROR',message.params.args.map(item=>item.value || item.description || '').join(' '));
    if (message.method === 'Network.loadingFailed') responses.push({ failed: message.params.errorText, blocked: message.params.blockedReason || '' });
    if (message.method === 'Network.responseReceived' && /\/api\/html-image|\/tone\.wav|\/clip\.webm/.test(message.params.response.url)) responses.push({ url: message.params.response.url.replace(/\/[A-Za-z0-9_-]{24,}(?=\/|\?|$)/g, '/[capability]'), status: message.params.response.status });
    if (message.method === 'Network.requestWillBeSent' && message.params.request.url.startsWith('https://svg-probe.invalid/')) forbidden.push(message.params.request.url);
    if (message.method === 'Fetch.requestPaused') { void cdp('Fetch.fulfillRequest', { requestId: message.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'image/png' }], body: fixture.png.toString('base64') }); return; }
    if (!message.id || !pending.has(message.id)) return;
    const pair = pending.get(message.id); pending.delete(message.id); message.error ? pair.reject(Error(message.error.message)) : pair.resolve(message.result);
  });
  await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable');
  await cdp('Fetch.enable', { patterns: [{ urlPattern: 'https://images.example.test/*' }] });
  await cdp('Page.navigate', { url: `http://${lanOrigin?'nodevision.test':'127.0.0.1'}:${server.address().port}/` });
  let ready = false;
  for (let i = 0; i < 200; i++) { const r = await cdp('Runtime.evaluate', { expression: "Boolean(document.querySelector('#login-form'))", returnByValue: true }); if (r.result.value) { ready = true; break; } await sleep(100); }
  if (!ready) throw Error('Production login form did not appear.');
  await cdp('Runtime.evaluate', { expression: "const f=document.querySelector('#login-form');f.elements.username.value='admin';f.elements.password.value='admin';f.requestSubmit()" });
  let loggedIn = false;
  for (let i = 0; i < 300; i++) { const r = await cdp('Runtime.evaluate', { expression: "!document.querySelector('#app-shell')?.classList.contains('hidden')", returnByValue: true }); if (r.result.value) { loggedIn = true; break; } await sleep(100); }
  if (!loggedIn) throw Error('Production login did not complete.');
  const session = await cdp('Runtime.evaluate', { expression: "fetch('/api/session').then(r=>r.json())", awaitPromise: true, returnByValue: true });
  if (!session.result.value?.loggedIn) throw Error('Production session was not authenticated.');
  await cdp('Runtime.evaluate', { expression: "window.__ticketDiagnostics=[];window.__previewDiagnostics=[];const originalFetch=window.fetch;window.fetch=async (...args)=>{if(args[0]==='/api/html-image-previews'){const h=JSON.parse(args[1].body).html.replace(new RegExp('/api/(?:html-image|document-media)-content/[A-Za-z0-9_-]+','g'),'[capability]');window.__previewDiagnostics.push({start:h.slice(0,1400),end:h.slice(-1000)})}const r=await originalFetch(...args);if(args[0]==='/api/html-image-tickets'){const d=await r.clone().json();window.__ticketDiagnostics.push({issued:d.urls?.filter(Boolean).length,total:d.urls?.length})}return r};document.body.innerHTML='<div id=viewer style=\"width:800px;height:400px\"></div><div id=editor style=\"width:800px;height:500px\"></div>';import('/Notebook/__image-acceptance.mjs')" });
  let result;
  for (let i = 0; i < 600; i++) {
    const evaluated = await cdp('Runtime.evaluate', { expression: 'JSON.stringify(window.__nvImageAcceptance || {})', returnByValue: true });
    result = JSON.parse(evaluated.result.value || '{}');
    if (result.phase === 'editor-visible') await cdp('Runtime.evaluate', { expression: 'window.__nvEditorCaptured=true' });
    if (result.done) break;
    await sleep(100);
  }
  if (!result?.done || result.error) {
    const diag = await cdp('Runtime.evaluate', { expression: 'JSON.stringify(window.__ticketDiagnostics)', returnByValue: true });
    throw Error(`${result?.error || `Image workflow timed out in ${result?.phase}.`}\nResponses: ${JSON.stringify(responses)}; issued: ${diag.result.value}`);
  }
  await cdp('Runtime.evaluate', { expression: "window.__nvImageCleanup();import('/Notebook/__resource-compatibility.mjs')" });
  let compatibility;
  for (let i = 0; i < 600; i++) {
    const evaluated = await cdp('Runtime.evaluate', { expression: 'JSON.stringify(window.__nvResourceCompatibility || {})', returnByValue: true });
    compatibility = JSON.parse(evaluated.result.value || '{}'); if (compatibility.done) break; await sleep(100);
  }
  if (!compatibility?.done || compatibility.error) {
    const debug=await cdp('Runtime.evaluate',{expression:'JSON.stringify(window.__previewDiagnostics?.at(-1))',returnByValue:true});
    throw Error(`${compatibility?.error || 'Resource compatibility probe timed out.'}\nPreview: ${debug.result.value}`);
  }
  const mediaFailures = ['published','viewer','editor'].filter(kind => {
    const presentation=compatibility[kind];
    return !presentation.played || !presentation.videoPlayed || presentation.videoWidth<1 || !presentation.tableVisible;
  });
  if (mediaFailures.length) throw Error(`Stored media or table did not render: ${JSON.stringify(Object.fromEntries(mediaFailures.map(kind => [kind, compatibility[kind]])))}; responses: ${JSON.stringify(responses)}`);
  if (!compatibility.published.iframeLoaded || !compatibility.viewer.iframeLoaded || !compatibility.editor.iframePresent || compatibility.isolated.iframe || !compatibility.isolated.preservesIframe || !compatibility.isolated.tableVisible) throw Error('Nested document or canonical table behavior failed.');
  if (!compatibility.published.score || !compatibility.editor.score || !compatibility.viewer.score || !compatibility.viewer.scoreFollowsScroll || !compatibility.viewer.scorePlayable || !compatibility.viewer.scorePlayed || !compatibility.viewer.scoreDisposed || !compatibility.viewer.scoreBlobRevoked || !compatibility.waveform || !compatibility.isolated.preservesScore || !compatibility.isolated.preservesAudio) throw Error('MIDI, waveform or canonical resource preservation failed.');
  const verify = await cdp('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async()=>{
    const issue=await fetch('/api/html-image-tickets',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({paths:['notes/deep/same.png']})});
    const ticket=await issue.json();
    const load=url=>new Promise(resolve=>{const i=new Image();i.onload=()=>resolve(i.naturalWidth>0);i.onerror=()=>resolve(false);i.src=url+'?'+Math.random()});
    const before=await load(ticket.urls[0]);
    const loggedOut=(await fetch('/api/logout',{method:'POST'})).ok;
    const after=await load(ticket.urls[0]);
    return {issued:issue.status,before,loggedOut,after,session:(await fetch('/api/session').then(r=>r.json())).loggedIn};
  })()` });
  if (verify.exceptionDetails) throw Error(verify.exceptionDetails.text);
  const auth = verify.result.value;
  if (auth.issued !== 200 || !auth.before || !auth.loggedOut || auth.after || auth.session) throw Error(`Session revocation failed: ${JSON.stringify(auth)}`);
  if (forbidden.length || svgRequests || result.svgExecuted) throw Error('SVG attempted executable or external content.');
  const saved = await readFile(path.join(notebook, 'notes/deep/page.html'), 'utf8');
  if (!saved.includes('Inserted image') || saved.includes('/api/html-image-content/')) throw Error('Auth workflow lost canonical references.');
  console.log('NV_HTML_PRODUCTION_AUTH ' + JSON.stringify({ ok: true, unauthenticatedStatus: denied.status, auth, viewerImages: result.finalViewer.images.length, legacyImages: result.legacyImages, isolatedImages: result.editorImages, svgExecuted: result.svgExecuted, svgExternalRequests: forbidden.length + svgRequests, compatibility }));
} finally {
  socket?.close();
  if (browser && browser.exitCode === null) { const stopped = new Promise(resolve => browser.once('exit', resolve)); browser.kill('SIGTERM'); await Promise.race([stopped, sleep(5000)]); if (browser.exitCode === null && browser.signalCode === null) browser.kill('SIGKILL'); }
  if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

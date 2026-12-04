// Nodevision/scripts/test-secure-document-browser.mjs
// This script probes production document responses in a disposable authenticated Chromium workspace.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = await fs.mkdtemp('/tmp/nv-secure-document-'); process.env.NODEVISION_ROOT = temp;
let server, phpServer, browser, ws;
try {
  const notebook = path.join(temp, 'Notebook'); await fs.mkdir(notebook);
  const fixture = `<!doctype html><html><body><p is="nv-safe-paragraph">Original safely retained</p><nv-security-probe></nv-security-probe><img src="/api/probe-disallowed" onerror="window.__nvProbeExecuted=1"><script>
  (async () => { const result = {kind:'nv-probe',origin:self.origin};
    try { await fetch('/__nv_csrf_probe', {method:'POST',mode:'no-cors',credentials:'include',body:'harmless probe'}); result.requestSent=true; } catch { result.requestSent=false; }
    try { await fetch('/api/files/save-data', {method:'POST',mode:'no-cors',credentials:'include',body:new URLSearchParams({filename:'opaque-probe.txt',content:'harmless probe'})}); result.actualWriteAttempt=true; } catch { result.actualWriteAttempt=false; }
    try { await fetch('/api/delete', {method:'POST',mode:'no-cors',credentials:'include',body:new URLSearchParams({path:'protected-probe.txt'})}); result.actualDeleteAttempt=true; } catch { result.actualDeleteAttempt=false; }
    try { const upload = new FormData(); upload.append('file', new Blob(['opaque upload']), 'opaque-upload.txt'); await fetch('/api/file/upload-binary', {method:'POST',mode:'no-cors',credentials:'include',body:upload}); result.actualUploadAttempt=true; } catch { result.actualUploadAttempt=false; }
    try { parent.document.body; result.parentDenied=false; } catch { result.parentDenied=true; }
    try { void parent.__nvActiveHtmlEditorContext; result.parentApiDenied=false; } catch { result.parentApiDenied=true; }
    if (parent !== self) { try { parent.location.href='/probe-navigation'; result.navigationDenied=false; } catch { result.navigationDenied=true; } }
    try { await import('/DeviceManagement/ApplicationDeviceService.mjs'); result.importDenied=false; } catch { result.importDenied=true; }
    try { await import('/DeviceManagement/PermissionManager.mjs'); result.permissionImportDenied=false; } catch { result.permissionImportDenied=true; }
    try { await navigator.serviceWorker.register('/probe-worker.js'); result.workerDenied=false; } catch { result.workerDenied=true; }
    try { await fetch('/api/topLevelNodes'); result.fetchDenied=false; } catch { result.fetchDenied=true; }
    result.handlerExecuted = window.__nvHandlerProbe === 1;
    document.body.dataset.result=JSON.stringify(result); parent.postMessage(result,'*');
  })();</script></body></html>`;
  await fs.writeFile(path.join(notebook, 'probe.html'), fixture);
  await fs.writeFile(path.join(notebook, 'probe.svg'), `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" onload="window.parent.__nvSvgProbe=1"><script>window.parent.__nvSvgProbe=2</script><rect width="20" height="20" fill="red"/><image href="data:image/png;base64,AA==" onerror="window.parent.__nvSvgProbe=4"/><foreignObject width="20" height="20"><div xmlns="http://www.w3.org/1999/xhtml" onclick="window.parent.__nvSvgProbe=3">probe</div></foreignObject></svg>`);
  await fs.writeFile(path.join(notebook, 'ordinary.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect id="original" width="20" height="20" fill="red"/></svg>');
  await fs.writeFile(path.join(notebook, 'protected-probe.txt'), 'must remain');
  await fs.writeFile(path.join(temp, 'outside-secret.txt'), 'outside notebook');
  await fs.symlink(path.join(temp, 'outside-secret.txt'), path.join(notebook, 'outside-link.txt'));
  await fs.writeFile(path.join(notebook, 'malformed.svg'), '<svg><foreignObject><img src="/api/probe-disallowed">');
  const world = { type: 'meta-world', version: 1, name: 'Curve probe', objects: [
    { id: 'ordinary-curve', type: 'math-function', equation: 'Math.pow(x, 2)', resolution: 16, limits: [-2, 2] },
    { id: 'hostile-curve', type: 'math-function', equation: '(globalThis.__nvWorldProbe=1,Math.sin(x))', resolution: 16, limits: [-2, 2] }
  ] };
  await fs.writeFile(path.join(notebook, 'curve-world.html'), `<!doctype html><script id="nodevision-metaworld" type="application/json">${JSON.stringify(world)}</script>`);
  await fs.writeFile(path.join(notebook, 'world-probe.html'), '<!doctype html><img src="/api/probe-disallowed"><script id="nodevision-metaworld" type="application/json">{"worldType":"NodevisionMetaWorld"}</script>');
  await fs.writeFile(path.join(notebook, 'template-evil.mjs'), 'window.__nvTemplateProbe=1; export function enhanceTemplateForm() {}');
  phpServer = http.createServer((_req, res) => { res.setHeader('Content-Type', 'text/html; charset=utf-8'); res.end(fixture); });
  await new Promise((resolve, reject) => { phpServer.once('error', reject); phpServer.listen(0, '127.0.0.1', resolve); });
  const { default: createApp } = await import('../ApplicationSystem/server.mjs');
  const app = await createApp({ runtimeRoot: temp, applicationSystemRoot: path.join(repo, 'ApplicationSystem'), nodeModulesDir: path.join(repo, 'ApplicationSystem/node_modules'), host: '127.0.0.1', port: 0, phpProxyTarget: `http://127.0.0.1:${phpServer.address().port}` });
  await fs.writeFile(path.join(temp, 'UserSettings', 'probe.html'), fixture);
  await fs.writeFile(path.join(temp, 'UserData', 'data', 'probe.html'), fixture);
  await fs.writeFile(path.join(temp, 'UserData', 'data', 'probe.json'), '{"ok":true}');
  await fs.writeFile(path.join(temp, 'UserData', 'data', 'probe.mjs'), 'export const ok = true;');
  const modeLayouts = path.join(temp, 'UserSettings', 'ModeLayouts'); await fs.mkdir(modeLayouts, { recursive: true });
  await fs.writeFile(path.join(modeLayouts, 'MidEditorMode.mjs'), 'window.__nvModeLayoutProbe=1; export default {};');
  await fs.writeFile(path.join(modeLayouts, 'ScadEditorMode.json'), 'window.__nvModeLayoutProbe=2');
  await fs.writeFile(path.join(modeLayouts, 'GifEditorMode.json'), JSON.stringify({ id: 'CustomGifLayout', type: 'row', children: [{ type: 'cell', id: 'GraphicalEditor', role: 'activeEditor', panelClass: 'EditorPanel' }] }));
  const requestProbes = [], writeProbes = [];
  server = http.createServer((req, res) => {
    if (req.url === '/__nv_csrf_probe' && req.method === 'POST') {
      requestProbes.push({ origin: req.headers.origin || null, cookiePresent: !!req.headers.cookie });
      req.resume(); res.writeHead(204).end(); return;
    }
    if (['/api/files/save-data', '/api/delete', '/api/file/upload-binary'].includes(req.url) && req.method === 'POST') {
      const requestPath = req.url;
      res.on('finish', () => writeProbes.push({ path: requestPath, origin: req.headers.origin || null, cookiePresent: !!req.headers.cookie, status: res.statusCode }));
    }
    app(req, res);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const unauthBase = `http://127.0.0.1:${server.address().port}`;
  const unauthWrite = await fetch(`${unauthBase}/api/files/save-data`, { method: 'POST', headers: { 'content-type': 'application/json', origin: unauthBase }, body: JSON.stringify({ filename: 'unauthorized.txt', content: 'probe' }) });
  const unauthDownload = await fetch(`${unauthBase}/api/download?path=probe.html`, { redirect: 'manual' });
  if (unauthWrite.status !== 401 || unauthDownload.status !== 401) throw Error(`Unauthenticated data routes returned ${unauthWrite.status}, ${unauthDownload.status}`);
  browser = spawn('chromium', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1200,900', '--remote-debugging-port=0', `--user-data-dir=${temp}/browser`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output = ''; const timer = setTimeout(() => reject(Error('Chromium endpoint timeout')), 20000); browser.stderr.on('data', data => { output += data; const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timer); resolve(match[1]); } }); browser.on('exit', () => reject(Error('Chromium exited'))); });
  ws = new WebSocket(endpoint); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let seq = 0, phase = 'before'; const pending = new Map(), probeRequests = [];
  ws.onmessage = event => {
    const message = JSON.parse(event.data), item = pending.get(message.id);
    if (item) { pending.delete(message.id); message.error ? item.reject(Error(message.error.message)) : item.resolve(message.result); }
    if (message.method === 'Runtime.consoleAPICalled') {
      const marker = message.params.args?.[0]?.value;
      if (marker === 'NV_ISOLATED_NETWORK_START') phase = 'isolated';
      if (marker === 'NV_ISOLATED_NETWORK_END') phase = 'after';
      if (marker === 'NV_WORLD_NETWORK_START') phase = 'world';
      if (marker === 'NV_WORLD_NETWORK_END') phase = 'after';
      if (marker === 'NV_SCORE_NETWORK_START') phase = 'score';
      if (marker === 'NV_SCORE_NETWORK_END') phase = 'after';
      if (marker === 'NV_TEMPLATE_NETWORK_START') phase = 'template';
      if (marker === 'NV_TEMPLATE_NETWORK_END') phase = 'after';
      if (marker === 'NV_FOOTNOTE_NETWORK_START') phase = 'footnote';
      if (marker === 'NV_FOOTNOTE_NETWORK_END') phase = 'after';
      if (marker === 'NV_PANEL_NETWORK_START') phase = 'panel';
      if (marker === 'NV_PANEL_NETWORK_END') phase = 'after';
      if (marker === 'NV_SVG_NETWORK_START') phase = 'svg';
      if (marker === 'NV_SVG_NETWORK_END') phase = 'after';
    }
    if (message.method === 'Network.requestWillBeSent' && ['/api/probe-disallowed', '/Notebook/template-evil.mjs'].some(path => message.params.request.url.includes(path))) probeRequests.push({ phase, url: message.params.request.url });
  };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page');
  const { sessionId } = await call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  await call('Runtime.enable', {}, sessionId); await call('Network.enable', {}, sessionId);
  await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` }, sessionId);
  for (let i = 0; i < 200; i++) { const state = await call('Runtime.evaluate', { expression: "document.readyState === 'complete' && !!document.querySelector('#login-form')", returnByValue: true }, sessionId); if (state.result?.value) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  const expression = await fs.readFile(new URL('./secure-document-browser-case.mjs', import.meta.url), 'utf8');
  const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  if (!probeRequests.some(request => request.phase === 'before') || probeRequests.some(request => ['isolated', 'svg', 'world', 'score', 'template', 'footnote', 'panel'].includes(request.phase))) throw Error(`Unexpected authored resource activity: ${JSON.stringify(probeRequests)}`);
  const directProbes = {};
  for (const url of ['/Notebook/probe.html', '/UserSettings/probe.html', '/public/data/probe.html', '/php/probe.php']) {
    const direct = await call('Target.createTarget', { url: `http://127.0.0.1:${server.address().port}${url}` });
    const directSession = (await call('Target.attachToTarget', { targetId: direct.targetId, flatten: true })).sessionId;
    let directProbe;
    for (let i = 0; i < 200; i++) {
      const state = await call('Runtime.evaluate', { expression: 'document.body?.dataset.result || null', returnByValue: true }, directSession);
      if (state.result?.value) { directProbe = JSON.parse(state.result.value); break; }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    if (!directProbe || directProbe.origin !== 'null' || !directProbe.importDenied || !directProbe.permissionImportDenied || !directProbe.workerDenied || !directProbe.fetchDenied) throw Error(`Direct navigation escaped sandbox at ${url}: ${JSON.stringify(directProbe)}`);
    directProbes[url] = directProbe;
    await call('Target.closeTarget', { targetId: direct.targetId });
  }
  const version = spawnSync('chromium', ['--version'], { encoding: 'utf8' }).stdout.trim();
  if (!requestProbes.some(probe => probe.origin === 'null')) throw Error('Opaque document did not reach harmless state-changing request probe');
  for (const pathname of ['/api/files/save-data', '/api/delete', '/api/file/upload-binary']) {
    if (!writeProbes.some(probe => probe.path === pathname && probe.origin === 'null' && probe.status === 401)) throw Error(`Opaque document did not reach and get refused by ${pathname}: ${JSON.stringify(writeProbes)}`);
  }
  if ((await fs.readFile(path.join(notebook, 'protected-probe.txt'), 'utf8')) !== 'must remain') throw Error('Opaque document changed the protected Notebook fixture');
  try { await fs.access(path.join(notebook, 'opaque-upload.txt')); throw Error('Opaque document uploaded a file'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  for (const name of ['opaque-probe.txt', 'unauthorized.txt']) {
    try { await fs.access(path.join(temp, 'UserData', 'data', name)); throw Error(`Unauthorized write succeeded: ${name}`); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  console.log('NV_SECURE_DOCUMENT_RESULT ' + JSON.stringify({ browser: version, ...result.result.value, directProbes, probeRequests, requestProbes, writeProbes }));
} finally {
  ws?.close(); browser?.kill(); server?.closeAllConnections();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  phpServer?.closeAllConnections(); if (phpServer?.listening) await new Promise(resolve => phpServer.close(resolve));
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

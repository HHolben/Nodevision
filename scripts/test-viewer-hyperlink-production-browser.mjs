// Exercise an HTML hyperlink through the production Viewer and verify application and displayed-document state.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { stopBrowser } from './r1/stop-browser.mjs';
import { createCarolFixture } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCarolFixture.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const requireNoExecutableConfirm = process.env.NV_REQUIRE_NO_EXECUTABLE_CONFIRM === '1' || process.argv.includes('--require-no-executable-confirm');
const temp = await fs.mkdtemp('/tmp/nv-link-repro-');
process.env.NODEVISION_ROOT = temp;
await fs.mkdir(path.join(temp, 'Notebook'), { recursive: true });
await fs.mkdir(path.join(temp, 'Notebook', 'sub'));
await fs.mkdir(path.join(temp, 'Notebook', 'other'));
await fs.mkdir(path.join(temp, 'UserSettings'), { recursive: true });
await fs.writeFile(path.join(temp, 'UserSettings', 'DefaultLayout.json'), JSON.stringify({ workspace: { type: 'row', children: [
  { type: 'cell', id: 'FileManager', module: '/PanelInstances/InfoPanels/FileManager.mjs', flex: '0 0 16%' },
  { type: 'cell', id: 'FileView', module: '/PanelInstances/ViewPanels/FileView.mjs', flex: '0 0 84%' }
] } }));
await fs.writeFile(path.join(temp, 'Notebook', 'index.html'), `<!DOCTYPE html><html><head></head><body>
<a href="sub/index.html" data-nv-link-type="external" target="_blank" rel="noopener noreferrer"><img src="sub/directory.png" alt="Inserted image" class="nv-editable-image" data-nv-linked-path="sub/directory.png" style="width:279px;height:279px;display:inline-block"><br>sub/index.html</a>
<a href="other/index.html" data-nv-link-type="external" target="_blank" rel="noopener noreferrer"><img src="other/directory.png" alt="Inserted image" class="nv-editable-image" data-nv-linked-path="other/directory.png" style="width:221px;height:382px;display:inline-block"><br>other/index.html</a>
<script>{"worldMode":"3d"}</script></body></html>`);
await fs.writeFile(path.join(temp, 'Notebook', 'other', 'index.html'), '<h1>Other directory index</h1>');
for (const directory of ['sub', 'other']) await fs.writeFile(path.join(temp, 'Notebook', directory, 'directory.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/9WQAAAAASUVORK5CYII=', 'base64'));
await fs.writeFile(path.join(temp, 'Notebook', 'source.html'), '<a href="target.html" style="display:block;padding:30px">Destination</a>');
await fs.writeFile(path.join(temp, 'Notebook', 'score.mid'), Buffer.from(createCarolFixture()));
await fs.writeFile(path.join(temp, 'Notebook', 'target.html'), '<h1>Target document</h1>');
await fs.writeFile(path.join(temp, 'Notebook', 'special.html'), '<a href="sub/name%20%23%20%25%20%C3%A9.txt" style="display:block;padding:30px">Special</a>');
await fs.writeFile(path.join(temp, 'Notebook', 'sub', 'name # % é.txt'), 'Special destination');
await fs.writeFile(path.join(temp, 'Notebook', 'sub', 'parent.html'), '<a href="../target.html" style="display:block;padding:30px">Parent</a>');
await fs.writeFile(path.join(temp, 'Notebook', 'sub', 'index.html'), '<h1>Directory index</h1>');
await fs.writeFile(path.join(temp, 'Notebook', 'directory.html'), '<a href="sub/" style="display:block;padding:30px">Directory</a>');
await fs.writeFile(path.join(temp, 'Notebook', 'absolute.html'), '<a href="/Notebook/target.html" style="display:block;padding:30px">Absolute</a>');
await fs.writeFile(path.join(temp, 'Notebook', 'external.html'), '<a href="https://example.invalid/path" style="display:block;padding:30px">External</a>');
await fs.writeFile(path.join(temp, 'Notebook', 'percent.html'), '<a href="literal%2523.txt" style="display:block;padding:30px">Literal percent</a>');
await fs.writeFile(path.join(temp, 'Notebook', 'literal%23.txt'), 'Literal percent destination');
await fs.writeFile(path.join(temp, 'Notebook', 'active.html'), '<a href="target.html" style="display:block;padding:30px">Executable destination</a><script>window.example = true</script>');
await fs.mkdir(path.join(temp, 'Notebook', 'Journal and Notebook', 'deep'), { recursive: true });
await fs.writeFile(path.join(temp, 'Notebook', 'Journal and Notebook', 'deep', 'index.html'), '<h1>Nested journal index</h1>');
await fs.writeFile(path.join(temp, 'Notebook', 'active-journal.html'), '<a href="Journal%20and%20Notebook/deep/index.html" data-nv-link-type="external" target="_blank" style="display:block;padding:30px">Nested journal index</a><script>window.example = true</script>');
await fs.writeFile(path.join(temp, 'Notebook', 'active-attack.html'), '<button style="display:block;padding:30px" onclick="parent.postMessage({kind:\'nodevision-viewer-link-request\',href:\'target.html\'},\'*\')">Unrelated control</button>');
await fs.writeFile(path.join(temp, 'Notebook', 'active-external.html'), '<a href="https://example.invalid/path" target="_blank" style="display:block;padding:30px">External</a><script>window.example=true</script>');
await fs.writeFile(path.join(temp, 'Notebook', 'active-escape.html'), '<a href="escape.txt" target="_blank" style="display:block;padding:30px">Escape</a><script>window.example=true</script>');
await fs.writeFile(path.join(temp, 'Notebook', 'active-fragment.html'), '<a href="#part" style="display:block;padding:30px">Fragment</a><div style="height:1800px"></div><h1 id="part">Anchor</h1><script>window.example = true</script>');
await fs.writeFile(path.join(temp, 'Notebook', 'missing.html'), '<a href="missing.txt" style="display:block;padding:30px">Missing</a>');
await fs.writeFile(path.join(temp, 'Notebook', 'escape.html'), '<a href="escape.txt" style="display:block;padding:30px">Escape</a>');
await fs.writeFile(path.join(temp, 'Notebook', 'fragment.html'), '<a href="#part" style="display:block;padding:30px">Fragment</a><div style="height:1800px"></div><h1 id="part">Anchor destination</h1>');
await fs.writeFile(path.join(temp, 'Notebook', 'source.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><a href="target.html"><rect width="200" height="100" fill="blue"/></a></svg>');
await fs.writeFile(path.join(temp, 'Notebook', 'image.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/9WQAAAAASUVORK5CYII=', 'base64'));
await fs.writeFile(path.join(temp, 'Notebook', 'image.html'), '<img src="image.png" alt="capability image">');
await fs.writeFile(path.join(temp, 'outside.txt'), 'outside');
await fs.symlink(path.join(temp, 'outside.txt'), path.join(temp, 'Notebook', 'escape.txt'));
let server, stopServer;
if (process.env.NV_TEST_NORMAL_STARTUP === '1') {
  await fs.symlink(path.join(repo, 'ApplicationSystem'), path.join(temp, 'ApplicationSystem'), 'dir');
  const reservations = [http.createServer(), http.createServer()];
  await Promise.all(reservations.map(socket => new Promise((resolve, reject) => { socket.once('error', reject); socket.listen(0, '127.0.0.1', resolve); })));
  const [port, phpPort] = reservations.map(socket => socket.address().port);
  await Promise.all(reservations.map(socket => new Promise(resolve => socket.close(resolve))));
  process.env.HOST = '127.0.0.1'; process.env.PORT = String(port);
  const { createRuntime } = await import('../ApplicationSystem/core/runtime.js');
  const runtime = createRuntime({ runtimeRoot:temp, host:'127.0.0.1', port, phpPort, phpEnabled:true, phpRunner:'local-dev', dev:true, portFallback:false });
  const instance = await runtime.start();
  server = instance.server;
  stopServer = async () => { server.closeAllConnections(); await instance.stop(); };
} else {
  const { default: createApp } = await import('../ApplicationSystem/server.mjs');
  const app = await createApp({ runtimeRoot: temp, applicationSystemRoot: path.join(repo, 'ApplicationSystem'), nodeModulesDir: path.join(repo, 'ApplicationSystem/node_modules'), host: '127.0.0.1', port: 0 });
  server = http.createServer(app);
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  stopServer = async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); };
}
let blockedProbeRequests = 0;
server.on('request', req => { if (req.url.includes('nv_csp_probe=1')) blockedProbeRequests++; });
const browserHost = process.env.NV_TEST_NORMAL_STARTUP === '1' ? 'localhost' : '127.0.0.1';
const browser = spawn('chromium', ['--headless', '--no-sandbox', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--window-size=1200,900', '--remote-debugging-port=0', `--user-data-dir=${temp}/browser`, `http://${browserHost}:${server.address().port}/`], { stdio: ['ignore', 'ignore', 'pipe'] });
try {
  const endpoint = await new Promise((resolve, reject) => {
    let output = ''; const timeout = setTimeout(() => reject(Error('Chromium endpoint timeout')), 20000);
    browser.stderr.on('data', data => { output += data; const m = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (m) { clearTimeout(timeout); resolve(m[1]); } });
    browser.on('exit', () => reject(Error('Chromium exited')));
  });
  const ws = new WebSocket(endpoint); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0; const pending = new Map();
  ws.onmessage = event => { const m = JSON.parse(event.data); if (m.method === 'Runtime.consoleAPICalled' && ['error','warning'].includes(m.params.type)) console.log('BROWSER', m.params.type, ...m.params.args.map(x => x.value || x.description || '')); if (m.method === 'Runtime.exceptionThrown') console.log('BROWSER exception', m.params.exceptionDetails.text); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result); } };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const target = (await call('Target.getTargets')).targetInfos.find(t => t.type === 'page');
  const { sessionId } = await call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  await call('Runtime.enable', {}, sessionId); await call('Page.enable', {}, sessionId);
  const evaluate = async (expression, awaitPromise = false) => { const r = await call('Runtime.evaluate', { expression, awaitPromise, returnByValue: true }, sessionId); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const wait = async (expression, label, limit = 300) => { for (let i = 0; i < limit; i++) { if (await evaluate(expression)) return; await new Promise(r => setTimeout(r, 100)); } throw Error('Timed out: ' + label); };
  await wait("document.readyState==='complete' && !!document.querySelector('#login-form')", 'login');
  await evaluate(`(()=>{const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit()})()`);
  await wait("!document.querySelector('#app-shell').classList.contains('hidden')", 'workspace');
  await wait("!!document.querySelector('#file-list') && !!document.querySelector('[data-nv-file-view-root]')", 'saved split layout');
  await wait("!!document.querySelector('#file-list [data-full-path=\"index.html\"]')", 'root index in File Manager');
  const rootIndexPoint = await evaluate(`(()=>{const e=document.querySelector('#file-list [data-full-path="index.html"]'),r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',buttons:1,clickCount:1,...rootIndexPoint}, sessionId);
  await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',buttons:0,clickCount:1,...rootIndexPoint}, sessionId);
  await wait("window.NodevisionState?.activeFileViewPath==='index.html' && !!document.querySelector('[data-nv-file-view-root] iframe')", 'root index Viewer');
  await new Promise(r => setTimeout(r, 1000));
  assert.equal(await evaluate(`document.querySelector('[data-nv-file-view-root] iframe').contentDocument.querySelector('a').getAttribute('href')`), 'sub/index.html');
  assert.equal(await evaluate(`document.querySelector('[data-nv-file-view-root] iframe').contentDocument.elementFromPoint(30,30)?.tagName`), 'IMG', 'physical click hits the image inside the user-style link');
  const framePolicy = await evaluate(`(async()=>{const f=document.querySelector('[data-nv-file-view-root] iframe');return {sandbox:f.getAttribute('sandbox'),csp:(await fetch(f.src)).headers.get('content-security-policy')}})()`, true);
  assert.equal(framePolicy.sandbox, 'allow-same-origin');
  assert.match(framePolicy.csp, /^sandbox allow-same-origin; default-src 'none'/);
  await evaluate(`document.querySelector('[data-nv-file-view-root] iframe').contentDocument.querySelector('a img').click()`);
  await new Promise(r => setTimeout(r, 200));
  assert.equal(await evaluate("!!document.querySelector('[data-nv-viewer-link-confirmation]')"), false, 'synthetic user-style image click cannot navigate');
  const rootLinkPoint = await evaluate(`(()=>{const f=document.querySelector('[data-nv-file-view-root] iframe'),r=f.getBoundingClientRect();return {x:r.x+30,y:r.y+30}})()`);
  await evaluate("window.__nvCodeEditorActivePath='index.html';window.__nvCodeEditorDirty=true");
  await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',buttons:1,clickCount:1,...rootLinkPoint}, sessionId);
  await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',buttons:0,clickCount:1,...rootLinkPoint}, sessionId);
  await wait("!!document.querySelector('dialog[data-instance-name=\"UnsavedPrompt\"][open]')", 'user-style link unsaved guard', 60);
  assert.equal(await evaluate("!!document.querySelector('[data-nv-viewer-link-confirmation]')"), false, 'no extra navigation confirmation precedes the unsaved guard');
  const rootCancelPoint = await evaluate(`(()=>{const e=[...document.querySelectorAll('dialog[data-instance-name="UnsavedPrompt"] button')].find(b=>b.textContent==='Cancel'),r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',buttons:1,clickCount:1,...rootCancelPoint}, sessionId);
  await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',buttons:0,clickCount:1,...rootCancelPoint}, sessionId);
  assert.equal(await evaluate("window.__nvCodeEditorDirty && window.selectedFilePath==='index.html'"), true, 'cancel preserves edits and selection');
  await evaluate('window.__nvCodeEditorDirty=false;window.__nvCodeEditorActivePath=null');
  await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',buttons:1,clickCount:1,...rootLinkPoint}, sessionId);
  await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',buttons:0,clickCount:1,...rootLinkPoint}, sessionId);
  await wait("window.selectedFilePath==='sub/index.html' && window.NodevisionState?.activeFileViewPath==='sub/index.html' && document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.body?.innerText.includes('Directory index')", 'saved-layout root to subdirectory index', 60);
  assert.equal(await evaluate("!!document.querySelector('[data-nv-viewer-link-confirmation]')"), false, 'JSON-only document navigates in one click');
  await wait("window.currentDirectoryPath==='sub' && document.querySelector('#file-list [data-full-path=\"sub/index.html\"]')?.classList.contains('selected')", 'saved-layout File Manager follows index link', 60);
  const clickSavedLayoutControl = async expression => {
    const point = await evaluate(`(()=>{const e=${expression},r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',buttons:1,clickCount:1,...point}, sessionId);
    await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',buttons:0,clickCount:1,...point}, sessionId);
  };
  const backToUserIndex = async () => {
    try { await wait("!document.querySelector('[data-nv-file-view-nav-action=back]')?.disabled", 'saved-layout back enabled', 60); }
    catch (error) { console.error('Saved layout history', await evaluate(`(async()=>({history:(await import('/FileViewNavigation/FileViewVisitHistory.mjs')).getFileViewHistoryState(),selected:window.selectedFilePath,buttons:[...document.querySelectorAll('[data-nv-file-view-nav-action]')].map(e=>({action:e.dataset.nvFileViewNavAction,disabled:e.disabled,visible:!!e.getClientRects().length}))}))()`, true)); throw error; }
    await clickSavedLayoutControl("document.querySelector('[data-nv-file-view-nav-action=back]')");
    await wait("window.selectedFilePath==='index.html' && window.NodevisionState?.activeFileViewPath==='index.html'", 'saved-layout return to root index', 60);
    await new Promise(r => setTimeout(r, 500));
  };
  const clickUserImage = async (index, expectedHref) => {
    const result = await evaluate(`(()=>{const doc=document.querySelector('[data-nv-file-view-root] iframe').contentDocument,a=doc.querySelectorAll('a')[${index}],img=a.querySelector('img');img.scrollIntoView({block:'center',inline:'center'});const r=img.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,href:a.getAttribute('href'),hit:doc.elementFromPoint(x,y)?.tagName}})()`);
    assert.equal(result.href, expectedHref);
    assert.equal(result.hit, 'IMG', 'click must hit the link image');
    const frameRect = await evaluate(`(()=>{const r=document.querySelector('[data-nv-file-view-root] iframe').getBoundingClientRect();return {x:r.x,y:r.y}})()`);
    const point = {x:frameRect.x+result.x,y:frameRect.y+result.y};
    await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',buttons:1,clickCount:1,...point}, sessionId);
    await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',buttons:0,clickCount:1,...point}, sessionId);
    await wait(`window.selectedFilePath===${JSON.stringify(expectedHref)}`, 'one-click destination', 60);
    assert.equal(await evaluate("!!document.querySelector('[data-nv-viewer-link-confirmation]')"), false, 'routine link has no confirmation');
  };
  await backToUserIndex();
  await clickUserImage(1, 'other/index.html');
  await wait("window.selectedFilePath==='other/index.html' && window.NodevisionState?.activeFileViewPath==='other/index.html' && document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.body?.innerText.includes('Other directory index')", 'second user-style link destination', 60);
  await wait("window.currentDirectoryPath==='other' && document.querySelector('#file-list [data-full-path=\"other/index.html\"]')?.classList.contains('selected')", 'File Manager follows second link', 60);
  await backToUserIndex();
  await wait("!document.querySelector('[data-nv-file-view-nav-action=forward]')?.disabled", 'saved-layout forward enabled', 60);
  await clickSavedLayoutControl("document.querySelector('[data-nv-file-view-nav-action=forward]')");
  await wait("window.selectedFilePath==='other/index.html' && window.NodevisionState?.activeFileViewPath==='other/index.html'", 'saved-layout forward to second destination', 60);
  await backToUserIndex();
  await clickUserImage(0, 'sub/index.html');
  await wait("window.selectedFilePath==='sub/index.html' && window.NodevisionState?.activeFileViewPath==='sub/index.html'", 'repeated user-style link navigation', 60);
  const policy = await evaluate(`(async()=>{window.__sandboxAttack=false;const response=await fetch('/api/html-image-previews',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:'attack.html',passive:true,html:'<script>parent.__sandboxAttack=true<\/script><img src="/api/health?nv_csp_probe=1" onerror="parent.__sandboxAttack=true"><link rel="stylesheet" href="/api/health?nv_csp_probe=1">'})});const {id}=await response.json();const url='/Notebook/attack.html?__nv_html_preview='+id;const header=(await fetch(url)).headers.get('content-security-policy');const f=document.createElement('iframe');f.sandbox='allow-scripts allow-same-origin';document.body.append(f);await new Promise(resolve=>{f.onload=resolve;f.src=url});await new Promise(resolve=>setTimeout(resolve,150));const result={header,executed:window.__sandboxAttack,accessible:!!f.contentDocument};f.remove();await fetch('/api/html-image-previews/'+id,{method:'DELETE'});return result})()`, true);
  assert.match(policy.header, /^sandbox allow-same-origin; default-src 'none'/);
  assert.equal(policy.executed, false, 'passive response CSP independently prevents scripts and event handlers');
  assert.equal(policy.accessible, true);
  assert.equal(blockedProbeRequests, 0, 'passive preview cannot make arbitrary authenticated resource requests');
  await evaluate(`(async()=>{const w=await import('/panels/workspace.mjs');const cell=await w.replaceWorkspaceWithPanel('FileManager',{panelClass:'InfoPanel'});await window.__nvOpenPanelTab(cell,'FileView','ViewPanel',{filePath:'source.html',allowDuplicateTab:true});})()`, true);
  await wait("!!document.querySelector('[data-nv-file-view-root] iframe') && window.NodevisionState?.activeFileViewPath==='source.html'", 'viewer');
  await new Promise(r => setTimeout(r, 1000));
  const before = await evaluate(`(()=>{const f=document.querySelector('[data-nv-file-view-root] iframe'),r=f.getBoundingClientRect();return {rect:{x:r.x,y:r.y,width:r.width,height:r.height},hit:document.elementFromPoint(r.x+30,r.y+30)?.outerHTML?.slice(0,200),x:r.x+30,y:r.y+30,doc:!!f.contentDocument,sandbox:f.getAttribute('sandbox'),src:f.src,state:window.NodevisionState.activeFileViewPath}})()`);
  assert.match(before.hit, /^<iframe\b/, 'the fixture link must be visible and unobstructed');
  const original = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'iframe' && item.parentId === target.targetId);
  let linkHref;
  if (original) {
    assert.ok(original.url.includes('/Notebook/source.html'), 'the source document must be loaded before the click');
    const originalSession = (await call('Target.attachToTarget', {targetId:original.targetId,flatten:true})).sessionId;
    const link = await call('Runtime.evaluate', {expression:'document.elementFromPoint(30,30)?.closest("a")?.getAttribute("href")',returnByValue:true}, originalSession);
    linkHref = link.result.value;
  } else {
    linkHref = await evaluate(`document.querySelector('[data-nv-file-view-root] iframe').contentDocument?.elementFromPoint(30,30)?.closest('a')?.getAttribute('href')`);
  }
  assert.equal(linkHref, 'target.html', 'the physical pointer must hit the fixture hyperlink');
  await call('Input.dispatchMouseEvent', { type:'mouseMoved', x:before.x, y:before.y }, sessionId);
  await call('Input.dispatchMouseEvent', { type:'mousePressed', button:'left', buttons:1, clickCount:1, x:before.x, y:before.y }, sessionId);
  await call('Input.dispatchMouseEvent', { type:'mouseReleased', button:'left', buttons:0, clickCount:1, x:before.x, y:before.y }, sessionId);
  for (let i = 0; i < 50; i++) {
    if (await evaluate("window.NodevisionState?.activeFileViewPath==='target.html'")) break;
    await new Promise(r => setTimeout(r, 100));
  }
  const after = await evaluate(`({state:window.NodevisionState.activeFileViewPath,selected:window.selectedFilePath,frame:document.querySelector('[data-nv-file-view-root] iframe')?.src})`);
  const targets = (await call('Target.getTargets')).targetInfos;
  const child = targets.find(item => item.type === 'iframe' && item.parentId === target.targetId);
  assert.equal(after.state, 'target.html', 'Viewer active-file state should follow the clicked link: ' + JSON.stringify({before,after,frameUrl:child?.url}));
  assert.equal(after.selected, 'target.html', 'canonical selection should follow the clicked link');
  let displayed;
  for (let i = 0; i < 50; i++) {
    const currentFrame = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'iframe' && item.parentId === target.targetId);
    if (currentFrame?.url.includes('/Notebook/target.html')) {
      const childSession = (await call('Target.attachToTarget', {targetId:currentFrame.targetId,flatten:true})).sessionId;
      displayed = (await call('Runtime.evaluate', {expression:'document.body.innerText',returnByValue:true}, childSession)).result.value;
    } else displayed = await evaluate(`document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.body?.innerText`);
    if (displayed?.includes('Target document')) break;
    await new Promise(r => setTimeout(r, 100));
  }
  assert.match(displayed || '', /Target document/);
  const openFile = async file => {
    await evaluate(`window.selectedFilePath=${JSON.stringify(file)}`);
    await wait(`window.NodevisionState?.activeFileViewPath===${JSON.stringify(file)} && !!document.querySelector('[data-nv-file-view-root] iframe')`, 'open ' + file);
    await new Promise(r => setTimeout(r, 700));
  };
  const clickFrame = async () => {
    const point = await evaluate(`(()=>{const f=document.querySelector('[data-nv-file-view-root] iframe'),r=f.getBoundingClientRect();return {x:r.x+30,y:r.y+30}})()`);
    await call('Input.dispatchMouseEvent', {type:'mouseMoved',...point}, sessionId);
    await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',buttons:1,clickCount:1,...point}, sessionId);
    await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',buttons:0,clickCount:1,...point}, sessionId);
  };
  const scoreRuntime = await evaluate("import('/ToolbarJSONfiles/installPublishedMidi.mjs').then(m=>m.installPublishedMidi('score-page.html'))", true);
  await fs.writeFile(path.join(temp, 'Notebook', 'score-page.html'), `<a href="target.html" style="display:block;padding:30px">Score page link</a><div data-nv-midi-score="score.mid" style="width:100%;max-width:800px"></div><div style="height:1800px"></div><script>/* nodevision-published-midi */ import(${JSON.stringify('./' + scoreRuntime)});</script>`);
  await openFile('score-page.html');
  await wait("!!document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.querySelector('[data-nv-view-score]') && !!document.querySelector('[data-nv-file-view-root] [data-nv-midi-score]')?.shadowRoot?.querySelector('svg')", 'verified score hosted in passive preview', 150);
  const scoreTop = await evaluate("document.querySelector('[data-nv-file-view-root] [data-nv-midi-score]').getBoundingClientRect().top");
  await evaluate("document.querySelector('[data-nv-file-view-root] iframe').contentWindow.scrollTo(0,80)");
  await wait(`document.querySelector('[data-nv-file-view-root] [data-nv-midi-score]')?.getBoundingClientRect().top < ${scoreTop-20}`, 'score follows passive frame scroll');
  await evaluate("document.querySelector('[data-nv-file-view-root] iframe').contentWindow.scrollTo(0,0)");
  await wait("document.querySelector('[data-nv-file-view-root] iframe').contentDocument.scrollingElement.scrollTop===0", 'score frame scroll reset');
  assert.equal(await evaluate("!!document.querySelector('[data-nv-file-view-root] [data-nv-midi-score]')?.shadowRoot?.querySelector('button:not(:disabled)')"), true, 'hosted score remains interactive');
  await clickFrame();
  await wait("window.selectedFilePath==='target.html' && document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.body?.innerText.includes('Target document')", 'score document single-click destination');
  assert.equal(await evaluate("!!document.querySelector('[data-nv-viewer-link-confirmation]')"), false, 'verified score does not require navigation confirmation');
  await openFile('special.html');
  await evaluate(`window.__viewerSelections=[];window.addEventListener('nodevision-selection-changed',e=>window.__viewerSelections.push(e.detail.path))`);
  await evaluate("document.querySelector('[data-nv-file-view-root] iframe').contentDocument.querySelector('a').click()");
  await new Promise(r => setTimeout(r, 100));
  assert.equal(await evaluate('window.selectedFilePath'), 'special.html', 'synthetic passive link click cannot navigate');
  await clickFrame();
  await wait("window.NodevisionState?.activeFileViewPath==='sub/name # % é.txt' && document.querySelector('[data-nv-file-view-root] pre')?.textContent==='Special destination'", 'encoded text destination');
  assert.equal(await evaluate('window.selectedFilePath'), 'sub/name # % é.txt');
  assert.equal(await evaluate("window.__viewerSelections.filter(path=>path==='sub/name # % é.txt').length"), 1, 'one canonical selection publication');
  await openFile('image.html');
  await wait("document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.querySelector('img')?.naturalWidth===1", 'authorized passive image resource');
  for (const source of ['sub/parent.html', 'absolute.html']) {
    await openFile(source); await clickFrame();
    await wait("window.selectedFilePath==='target.html' && document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.body?.innerText.includes('Target document')", source + ' destination');
  }
  await openFile('percent.html'); await clickFrame();
  await wait("window.selectedFilePath==='literal%23.txt' && document.querySelector('[data-nv-file-view-root] pre')?.textContent==='Literal percent destination'", 'literal percent filename');
  await openFile('directory.html'); await clickFrame();
  try { await wait("window.selectedFilePath==='sub' && window.NodevisionState.selectedFileIsDirectory===true && window.NodevisionState.activeFileViewPath==='sub/index.html' && document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.body?.innerText.includes('Directory index')", 'directory index and canonical selection', 60); }
  catch (error) { console.error('Directory diagnostics', await evaluate(`({selected:window.selectedFilePath,isDirectory:window.NodevisionState.selectedFileIsDirectory,active:window.NodevisionState.activeFileViewPath,root:document.querySelector('[data-nv-file-view-root]')?.dataset,body:document.querySelector('[data-nv-file-view-root]')?.innerText})`)); throw error; }
  await openFile('external.html');
  await evaluate(`document.querySelector('[data-nv-file-view-root] iframe').contentDocument.addEventListener('click',e=>{window.__externalPrevented=e.defaultPrevented})`);
  await clickFrame(); await new Promise(r => setTimeout(r, 250));
  assert.equal(await evaluate('window.__externalPrevented'), false, 'external URL keeps its native browser handling');
  assert.equal(await evaluate('window.selectedFilePath'), 'external.html', 'external URL does not change Notebook selection');

  await openFile('missing.html'); await clickFrame(); await new Promise(r => setTimeout(r, 350));
  assert.equal(await evaluate('window.selectedFilePath'), 'missing.html', 'missing destination does not change selection');
  assert.equal(await evaluate(`fetch('/api/notebook-navigation/authorize',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:'escape.txt'})}).then(r=>r.status)`, true), 404, 'symlink outside Notebook is denied');
  await openFile('escape.html'); await clickFrame(); await new Promise(r => setTimeout(r, 350));
  assert.equal(await evaluate('window.selectedFilePath'), 'escape.html', 'a physical link to a symlink escape is denied');
  await openFile('fragment.html'); await clickFrame();
  await wait("document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.scrollingElement?.scrollTop > 100", 'same-document anchor');
  assert.equal(await evaluate('window.selectedFilePath'), 'fragment.html', 'fragment scrolling preserves selection');
  await openFile('source.svg'); await clickFrame();
  await wait("window.selectedFilePath==='target.html' && document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.body?.innerText.includes('Target document')", 'SVG link destination');

  for (const source of ['active-external.html', 'active-escape.html']) {
    await openFile(source); await clickFrame(); await new Promise(r => setTimeout(r, 500));
    assert.equal(await evaluate('window.selectedFilePath'), source, 'blank-target external and unauthorized links do not change selection');
    assert.equal(await evaluate("!!document.querySelector('[data-nv-viewer-link-confirmation]')"), false, 'external and unauthorized targets cannot request an open confirmation');
  }

  await openFile('active-fragment.html');
  const fragmentTarget = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'iframe' && item.parentId === target.targetId);
  const fragmentSession = (await call('Target.attachToTarget', {targetId:fragmentTarget.targetId,flatten:true})).sessionId;
  await clickFrame();
  const fragment = await call('Runtime.evaluate', {expression:'({hash:location.hash,scroll:document.scrollingElement.scrollTop})',returnByValue:true}, fragmentSession);
  assert.equal(fragment.result.value.hash, '#part', 'executable fragment remains in the preview');
  assert.ok(fragment.result.value.scroll > 100, 'executable fragment scrolls within its own document');
  assert.equal(await evaluate('window.selectedFilePath'), 'active-fragment.html');

  await openFile('active-attack.html'); await clickFrame();
  await new Promise(resolve => setTimeout(resolve, 350));
  assert.equal(await evaluate("window.selectedFilePath"), 'active-attack.html', 'authored script cannot turn an unrelated physical click into navigation');
  if (await evaluate("!!document.querySelector('[data-nv-viewer-link-confirmation][open]')")) {
    const cancelAttack = await evaluate(`(()=>{const b=[...document.querySelectorAll('[data-nv-viewer-link-confirmation] button')].find(b=>b.textContent==='Cancel'),r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',buttons:1,clickCount:1,...cancelAttack}, sessionId);
    await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',buttons:0,clickCount:1,...cancelAttack}, sessionId);
  }

  if (requireNoExecutableConfirm) {
    await openFile('active-journal.html');
    const journalFrame = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'iframe' && item.parentId === target.targetId);
    assert.ok(journalFrame, 'the representative journal uses an opaque executable preview');
    const journalSession = (await call('Target.attachToTarget', {targetId:journalFrame.targetId,flatten:true})).sessionId;
    assert.equal((await call('Runtime.evaluate', {expression:'window.example === true',returnByValue:true}, journalSession)).result.value, true, 'the authored widget script executes');
    await clickFrame();
    await wait("window.selectedFilePath==='Journal and Notebook/deep/index.html' || !!document.querySelector('[data-nv-viewer-link-confirmation][open]')", 'executable nested journal one-click navigation');
    assert.equal(await evaluate("!!document.querySelector('[data-nv-viewer-link-confirmation][open]')"), false, 'an ordinary nested journal link must not require confirmation');
    assert.equal(await evaluate('window.selectedFilePath'), 'Journal and Notebook/deep/index.html', 'the original click opens the nested journal');
  }

  await openFile('active.html');
  const activeFrame = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'iframe' && item.parentId === target.targetId);
  assert.ok(activeFrame, 'executable document retains opaque-origin isolation');
  await evaluate("window.__oldViewerFrame=document.querySelector('[data-nv-file-view-root] iframe').contentWindow");
  const activeSession = (await call('Target.attachToTarget', {targetId:activeFrame.targetId,flatten:true})).sessionId;
  await call('Runtime.evaluate', {expression:'document.querySelector("a").click()'}, activeSession);
  await call('Runtime.evaluate', {expression:'parent.postMessage({kind:"nodevision-viewer-link-request",href:"target.html"},"*")'}, activeSession);
  await evaluate("window.postMessage({kind:'nodevision-viewer-link-request',href:'target.html'},'*')");
  await new Promise(r => setTimeout(r, 250));
  assert.equal(await evaluate("!!document.querySelector('[data-nv-viewer-link-confirmation]')"), false, 'synthetic link activation cannot initiate navigation');
  await clickFrame();
  if (requireNoExecutableConfirm) {
    await wait("window.selectedFilePath==='target.html' || !!document.querySelector('[data-nv-viewer-link-confirmation][open]')", 'executable one-click navigation');
    assert.equal(await evaluate("!!document.querySelector('[data-nv-viewer-link-confirmation][open]')"), false, 'ordinary executable-document links must not require confirmation');
    assert.equal(await evaluate("window.selectedFilePath"), 'target.html', 'executable-document link must navigate on the original click');
  } else {
  await wait("!!document.querySelector('[data-nv-viewer-link-confirmation][open]')", 'executable link confirmation');
  await call('Runtime.evaluate', {expression:'for(let i=0;i<20;i++) parent.postMessage({kind:"nodevision-viewer-link-request",href:"target.html"},"*");parent.postMessage({kind:"arbitrary-command",command:"delete"},"*")'}, activeSession);
  await new Promise(r => setTimeout(r, 100));
  assert.equal(await evaluate("document.querySelectorAll('[data-nv-viewer-link-confirmation][open]').length"), 1, 'forged requests cannot create a navigation loop');
  await evaluate("window.__nvCodeEditorActivePath='active.html';window.__nvCodeEditorDirty=true");
  await evaluate("[...document.querySelectorAll('[data-nv-viewer-link-confirmation] button')].find(b=>b.textContent==='Open').click()");
  assert.equal(await evaluate('window.NodevisionState.activeFileViewPath'), 'active.html', 'synthetic confirmation cannot switch files');
  const pos = await evaluate(`(()=>{const b=[...document.querySelectorAll('[data-nv-viewer-link-confirmation] button')].find(b=>b.textContent==='Open'),r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',buttons:1,clickCount:1,...pos}, sessionId);
  await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',buttons:0,clickCount:1,...pos}, sessionId);
  await wait("!!document.querySelector('dialog[data-instance-name=\"UnsavedPrompt\"][open]')", 'unsaved-edit guard');
  assert.equal(await evaluate('window.NodevisionState.activeFileViewPath'), 'active.html', 'unsaved guard prevents the switch');
  const cancel = await evaluate(`(()=>{const b=[...document.querySelectorAll('dialog[data-instance-name="UnsavedPrompt"] button')].find(b=>b.textContent==='Cancel'),r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',buttons:1,clickCount:1,...cancel}, sessionId);
  await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',buttons:0,clickCount:1,...cancel}, sessionId);
  assert.equal(await evaluate('window.__nvCodeEditorDirty'), true, 'cancellation preserves dirty edits');
  await evaluate('window.__nvCodeEditorDirty=false;window.__nvCodeEditorActivePath=null');
  await new Promise(r => setTimeout(r, 1600)); await clickFrame();
  await wait("!!document.querySelector('[data-nv-viewer-link-confirmation][open]')", 'second executable link confirmation');
  const openAgain = await evaluate(`(()=>{const b=[...document.querySelectorAll('[data-nv-viewer-link-confirmation] button')].find(b=>b.textContent==='Open'),r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',buttons:1,clickCount:1,...openAgain}, sessionId);
  await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',buttons:0,clickCount:1,...openAgain}, sessionId);
  await wait("window.NodevisionState?.activeFileViewPath==='target.html' && document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.body?.innerText.includes('Target document')", 'confirmed executable navigation');
  }
  await evaluate("window.dispatchEvent(new MessageEvent('message',{origin:'null',source:window.__oldViewerFrame,data:{kind:'nodevision-viewer-link-request',href:'source.html'}}))");
  await new Promise(r => setTimeout(r, 100));
  assert.equal(await evaluate("window.selectedFilePath==='target.html' && !document.querySelector('[data-nv-viewer-link-confirmation]')"), true, 'disposed Viewer cannot request navigation');
  await evaluate(`(async()=>{const w=await import('/panels/workspace.mjs');const manager=await w.replaceWorkspaceWithPanel('FileManager',{panelClass:'InfoPanel'});const split=w.ensureAdjacentPanelCell({originCell:manager,panelId:'FileView',panelClass:'ViewPanel',reuseExistingPanel:false,reuseAdjacentSibling:false,activate:false});window.__linkViewerCell=split.cell})()`, true);
  await wait("!!document.querySelector('#file-list [data-full-path=\"source.html\"]')", 'File Manager source item');
  const clickParent = async expression => {
    const point = await evaluate(`(()=>{const e=${expression},r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',buttons:1,clickCount:1,...point}, sessionId);
    await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',buttons:0,clickCount:1,...point}, sessionId);
  };
  await clickParent("document.querySelector('#file-list [data-full-path=\"source.html\"]')");
  await evaluate(`window.__nvOpenPanelTab(window.__linkViewerCell,'FileView','ViewPanel',{filePath:'source.html'})`, true);
  await wait("document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.querySelector('a')?.getAttribute('href')==='target.html'", 'split File Viewer source');
  await evaluate('window.__viewerSelections=[]');
  await clickFrame();
  await wait("window.selectedFilePath==='target.html' && document.querySelector('#file-list [data-full-path=\"target.html\"]')?.classList.contains('selected')", 'File Manager destination selection');
  await new Promise(r => setTimeout(r, 300));
  assert.equal(await evaluate("window.__viewerSelections.filter(path=>path==='target.html').length"), 1, 'manager reveal does not duplicate canonical selection');
  await evaluate(`(async()=>{const w=await import('/panels/workspace.mjs');const manager=document.querySelector('#file-list').closest('.panel-cell');const split=w.ensureAdjacentPanelCell({originCell:manager,panelId:'GraphManager',panelClass:'InfoPanel',edge:'bottom',reuseExistingPanel:false,reuseAdjacentSibling:false,activate:false});await window.__nvOpenPanelTab(split.cell,'GraphManager','InfoPanel',{});window.__linkGraphCell=split.cell})()`, true);
  await wait("!!window.__linkGraphCell?.querySelector('[data-graph-instance-id]')?.__nvGraphManager?.graph?.getElementById('source.html')?.length", 'Graph Manager source node');
  await new Promise(r => setTimeout(r, 600));
  const graphPoint = await evaluate(`(()=>{const h=window.__linkGraphCell.querySelector('[data-graph-instance-id]'),cy=h.__nvGraphManager.graph,p=cy.getElementById('source.html').renderedPosition(),r=cy.container().getBoundingClientRect();return {x:r.x+p.x,y:r.y+p.y}})()`);
  await call('Input.dispatchMouseEvent', {type:'mousePressed',button:'left',buttons:1,clickCount:1,...graphPoint}, sessionId);
  await call('Input.dispatchMouseEvent', {type:'mouseReleased',button:'left',buttons:0,clickCount:1,...graphPoint}, sessionId);
  try { await wait("window.NodevisionNavigationState.getLastFileSelectionPanelType()==='GraphManager' && document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.querySelector('a')", 'Graph Manager source selected', 60); }
  catch (error) { console.error('Graph click diagnostics', await evaluate(`({last:window.NodevisionNavigationState.getLastFileSelectionPanelType(),selection:window.selectedFilePath,viewer:document.querySelector('[data-nv-file-view-root]')?.dataset.nvFileViewRenderedPath,hit:document.elementFromPoint(${graphPoint.x},${graphPoint.y})?.outerHTML?.slice(0,200),active:window.activeCell?.dataset.id})`)); throw error; }
  await clickFrame();
  await wait("window.selectedFilePath==='target.html' && window.__linkGraphCell.querySelector('[data-graph-instance-id]').__nvGraphManager.graph.getElementById('target.html').selected()", 'Graph Manager destination selected');
  await clickParent("document.querySelector('#file-list [data-full-path=\"source.html\"]')");
  await wait("window.NodevisionNavigationState.getLastFileSelectionPanelType()==='FileManager' && document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.querySelector('a')", 'return to File Manager');
  await clickFrame();
  await wait("window.selectedFilePath==='target.html' && document.querySelector('#file-list [data-full-path=\"target.html\"]')?.classList.contains('selected')", 'File Manager selected after manager switch');
  const navState = await evaluate(`(async()=>({history:(await import('/FileViewNavigation/FileViewVisitHistory.mjs')).getFileViewHistoryState(),buttons:[...document.querySelectorAll('[data-nv-file-view-nav-action]')].map(b=>({action:b.dataset.nvFileViewNavAction,disabled:b.disabled,visible:!!b.getClientRects().length}))}))()`, true);
  assert.equal(navState.history.canGoBack, true, 'Viewer history recorded link navigation');
  await clickParent("document.querySelector('[data-nv-file-view-nav-action=back]')");
  await wait("window.selectedFilePath==='source.html' && document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.querySelector('a')", 'Viewer back control');
  await wait("!document.querySelector('[data-nv-file-view-nav-action=forward]')?.disabled", 'forward enabled');
  await clickParent("document.querySelector('[data-nv-file-view-nav-action=forward]')");
  await wait("window.selectedFilePath==='target.html' && document.querySelector('[data-nv-file-view-root] iframe')?.contentDocument?.body?.innerText.includes('Target document')", 'Viewer forward control');
  console.log('Viewer hyperlink production browser regression passed, including encoded text and confirmed executable links.');
} finally { await stopBrowser(browser); await stopServer(); await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100}); }

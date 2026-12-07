// Exercise an HTML hyperlink through the production Viewer and verify application and displayed-document state.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { stopBrowser } from './r1/stop-browser.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const temp = await fs.mkdtemp('/tmp/nv-link-repro-');
process.env.NODEVISION_ROOT = temp;
await fs.mkdir(path.join(temp, 'Notebook'), { recursive: true });
await fs.mkdir(path.join(temp, 'Notebook', 'sub'));
await fs.writeFile(path.join(temp, 'Notebook', 'source.html'), '<a href="target.html" style="display:block;padding:30px">Destination</a>');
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
await fs.writeFile(path.join(temp, 'Notebook', 'active-fragment.html'), '<a href="#part" style="display:block;padding:30px">Fragment</a><div style="height:1800px"></div><h1 id="part">Anchor</h1><script>window.example = true</script>');
await fs.writeFile(path.join(temp, 'Notebook', 'missing.html'), '<a href="missing.txt" style="display:block;padding:30px">Missing</a>');
await fs.writeFile(path.join(temp, 'Notebook', 'escape.html'), '<a href="escape.txt" style="display:block;padding:30px">Escape</a>');
await fs.writeFile(path.join(temp, 'Notebook', 'fragment.html'), '<a href="#part" style="display:block;padding:30px">Fragment</a><div style="height:1800px"></div><h1 id="part">Anchor destination</h1>');
await fs.writeFile(path.join(temp, 'Notebook', 'source.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><a href="target.html"><rect width="200" height="100" fill="blue"/></a></svg>');
await fs.writeFile(path.join(temp, 'Notebook', 'image.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/9WQAAAAASUVORK5CYII=', 'base64'));
await fs.writeFile(path.join(temp, 'Notebook', 'image.html'), '<img src="image.png" alt="capability image">');
await fs.writeFile(path.join(temp, 'outside.txt'), 'outside');
await fs.symlink(path.join(temp, 'outside.txt'), path.join(temp, 'Notebook', 'escape.txt'));
const { default: createApp } = await import('../ApplicationSystem/server.mjs');
const app = await createApp({ runtimeRoot: temp, applicationSystemRoot: path.join(repo, 'ApplicationSystem'), nodeModulesDir: path.join(repo, 'ApplicationSystem/node_modules'), host: '127.0.0.1', port: 0 });
const server = http.createServer(app);
let blockedProbeRequests = 0;
server.on('request', req => { if (req.url.includes('nv_csp_probe=1')) blockedProbeRequests++; });
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
const browser = spawn('chromium', ['--headless', '--no-sandbox', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', '--window-size=1200,900', '--remote-debugging-port=0', `--user-data-dir=${temp}/browser`, `http://127.0.0.1:${server.address().port}/`], { stdio: ['ignore', 'ignore', 'pipe'] });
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

  await openFile('active-fragment.html');
  const fragmentTarget = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'iframe' && item.parentId === target.targetId);
  const fragmentSession = (await call('Target.attachToTarget', {targetId:fragmentTarget.targetId,flatten:true})).sessionId;
  await clickFrame();
  const fragment = await call('Runtime.evaluate', {expression:'({hash:location.hash,scroll:document.scrollingElement.scrollTop})',returnByValue:true}, fragmentSession);
  assert.equal(fragment.result.value.hash, '#part', 'executable fragment remains in the preview');
  assert.ok(fragment.result.value.scroll > 100, 'executable fragment scrolls within its own document');
  assert.equal(await evaluate('window.selectedFilePath'), 'active-fragment.html');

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
} finally { await stopBrowser(browser); server.closeAllConnections(); await new Promise(r=>server.close(r)); await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100}); }

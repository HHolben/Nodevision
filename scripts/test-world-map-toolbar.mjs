// Exercises the real workspace and toolbar against a disposable world and runtime.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { worldLoadingFixture } from './world-loading-fixture.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const temp = await fs.mkdtemp('/tmp/nv-world-toolbar-');
process.env.NODEVISION_ROOT = temp;
await fs.mkdir(path.join(temp, 'Notebook'), { recursive: true });
const fixture = worldLoadingFixture();
const raw = fixture.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1];
const world = JSON.parse(raw);
world.objects[1].terrainSource = 'procedural'; delete world.objects[1].geographic;
world.objects[1].size = [16, 16, 16];
await fs.writeFile(path.join(temp, 'Notebook', 'world.html'), fixture.replace(raw, JSON.stringify(world))); 
await fs.writeFile(path.join(temp, 'Notebook', 'other.txt'), 'Other document');
const { default: createApp } = await import('../ApplicationSystem/server.mjs');
const app = await createApp({ runtimeRoot: temp, applicationSystemRoot: path.join(repo, 'ApplicationSystem'), nodeModulesDir: path.join(repo, 'ApplicationSystem/node_modules'), host: '127.0.0.1', port: 0 });
const server = http.createServer(app);
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
const browser = spawn('chromium', ['--headless', '--no-sandbox', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage', `--window-size=${process.env.NV_WORLD_WINDOW_SIZE || '1200,900'}`, '--remote-debugging-port=0', `--user-data-dir=${temp}/browser`, `http://127.0.0.1:${server.address().port}/`], { stdio: ['ignore', 'ignore', 'pipe'] });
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
  await call('Runtime.enable', {}, sessionId);
  const evaluate = async (expression, awaitPromise = false) => { const r = await call('Runtime.evaluate', { expression, awaitPromise, returnByValue: true }, sessionId); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const wait = async (expression, label, limit = 300) => { for (let i = 0; i < limit; i++) { if (await evaluate(expression)) return; await new Promise(r => setTimeout(r, 100)); } throw Error('Timed out: ' + label + ' ' + JSON.stringify(await evaluate(`({mode:window.NodevisionState?.currentMode,panel:window.activePanel,ctx:!!window.VRWorldContext,path:window.VRWorldContext?.state?.currentWorldPath,objects:window.VRWorldContext?.objects?.length,body:document.body.innerText.slice(-1200)})`)));  };
  const click = async expression => {
    const pos = await evaluate(`(()=>{const e=${expression};if(!e)throw Error('Missing click target: '+JSON.stringify([...document.querySelectorAll('#global-toolbar button,.toolbar-dropdown-panel button')].map(b=>({text:b.textContent.trim(),visible:!!(b.getBoundingClientRect().width&&b.getBoundingClientRect().height)}))));e.scrollIntoView({block:'nearest',inline:'nearest'});const r=e.getBoundingClientRect();if(!r.width||!r.height)throw Error('Click target is not visible');const x=r.x+r.width/2,y=r.y+r.height/2,top=document.elementFromPoint(x,y);if(!e.contains(top))throw Error('Click blocked: '+e.textContent+' by '+top?.outerHTML?.slice(0,300)+' stack '+JSON.stringify((()=>{let n=e,a=[];while(n){let c=getComputedStyle(n);a.push([n.id||n.className,c.position,c.zIndex,c.transform,c.opacity]);n=n.parentElement}return a})()));return {x,y}})()`);
    await call('Input.dispatchMouseEvent', { type: 'mouseMoved', ...pos }, sessionId);
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', buttons: 1, clickCount: 1, ...pos }, sessionId);
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', buttons: 0, clickCount: 1, ...pos }, sessionId);
  };
  await wait("document.readyState==='complete' && !!document.querySelector('#login-form')", 'login');
  await evaluate(`(()=>{const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit()})()`);
  await wait("!document.querySelector('#app-shell').classList.contains('hidden')", 'workspace');
  await evaluate(`(async()=>{const w=await import('/panels/workspace.mjs');const cell=await w.replaceWorkspaceWithPanel('FileManager',{panelClass:'InfoPanel'});window.__worldToolbarCell=cell;await window.__nvOpenPanelTab(cell,'FileView','ViewPanel',{filePath:'world.html',allowDuplicateTab:true});})()`, true);
  const main = name => `[...document.querySelectorAll('#global-toolbar button')].find(e=>e.closest('.toolbar-button')?.dataset.heading===${JSON.stringify(name)})`;
  const menu = name => `[...document.querySelectorAll('.toolbar-dropdown-panel button')].find(e=>e.closest('.toolbar-button')?.dataset.heading===${JSON.stringify(name)}&&e.getBoundingClientRect().width&&e.getBoundingClientRect().height)`;
  await click(main('Edit')); await click(menu('Virtual World Editing'));
  await wait("window.VRWorldContext?.currentWorldDefinition && window.VRWorldContext?.objects?.some(o=>o.userData.terrainRuntime?.generator)", 'world editor', 200);
  await wait("window.NodevisionState?.currentMode==='Virtual World Editing'", 'editing mode');
  await evaluate('window.VRWorldContext.panel.worldReady', true);
  await click(main('Edit')); await wait(`!!(${menu('Edit World Map')})`, 'world map menu');
  await click(menu('Edit World Map'));
  await wait("!!document.querySelector('[data-world-map-editor] canvas')", 'world map panel', 80);
  if (!await evaluate("window.VRWorldContext.worldMapEditor?.canvas===document.querySelector('[data-world-map-editor] canvas')")) throw Error('Map did not use active world');
  if (process.env.NV_WORLD_GEOMETRY === '1') {
    const samples = [];
    const measure = async (label) => {
      await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))', true);
      const value = await evaluate(`(()=>{const panel=document.querySelector('[data-world-map-editor]'),button=panel.querySelector('.panel-close-btn'),toolbar=document.querySelector('#global-toolbar'),sub=document.querySelector('#sub-toolbar');const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom}};const b=button.getBoundingClientRect(),hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return {button:rect(button),panel:rect(panel),toolbar:rect(toolbar),sub:rect(sub),hit:hit?.outerHTML?.slice(0,200),reachable:button.contains(hit),toolbarHeight:getComputedStyle(document.documentElement).getPropertyValue('--nv-global-toolbar-height'),panelZ:getComputedStyle(panel).zIndex,toolbarZ:getComputedStyle(toolbar).zIndex}})()`);
      samples.push({ label, ...value });
    };
    for (const [width, height] of [[1200,900],[800,600],[600,700]]) {
      await call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
      await measure(`${width}x${height}`);
    }
    await evaluate("document.querySelector('#global-toolbar').style.paddingBottom='80px'");
    await measure('tall-toolbar');
    await new Promise(resolve => setTimeout(resolve, 150));
    await measure('tall-toolbar-settled');
    if (!samples.at(-1).reachable) throw Error('World Map close button remains obstructed after toolbar border-box resize');
    await evaluate("document.querySelector('#global-toolbar').style.paddingBottom=''");
    await call('Emulation.setDeviceMetricsOverride', { width: 1200, height: 900, deviceScaleFactor: 1, mobile: false }, sessionId);
    await measure('restored');
    console.log('NV_WORLD_GEOMETRY '+JSON.stringify(samples));
  }
  await click(main('Edit')); await click(menu('Edit World Map'));
  await wait("document.activeElement === window.VRWorldContext?.worldMapEditor?.canvas", 'existing map focus', 80);
  if (!await evaluate("document.querySelectorAll('[data-world-map-editor]').length===1")) throw Error('Duplicate map panel');
  await click("document.querySelector('[data-world-map-editor] .panel-close-btn')");
  await wait("!document.querySelector('[data-world-map-editor]')", "map closed");
  await click(main('Edit')); await click(menu('Edit World Map'));
  await wait("!!document.querySelector('[data-world-map-editor] canvas')", 'reopen map');
  await click(main('View')); await click(menu('Virtual World Viewing'));
  await wait("window.NodevisionState?.currentMode==='Virtual World Viewing'", 'viewing mode');
  await click(main('Edit'));
  if (await evaluate(`!!(${menu('Edit World Map')})`)) throw Error('Map command visible in viewer');
  await click(menu('Virtual World Editing'));
  await wait("window.NodevisionState?.currentMode==='Virtual World Editing' && window.VRWorldContext?.movementState?.playerMode==='creative'", 'editor restored');
  await click(main('Edit')); await wait(`!!(${menu('Edit World Map')})`, 'map menu restored');
  await click("document.querySelector('[data-world-map-editor] .panel-close-btn')");
  await wait("!document.querySelector('[data-world-map-editor]')", 'map closed before tab switch');
  await evaluate(`(async()=>{const cell=window.VRWorldContext.panel.closest('.panel-cell');window.__worldTabCell=cell;window.__worldTabId=cell.__nvPanelTabs.activeTabId;await window.__nvOpenPanelTab(cell,'FileView','ViewPanel',{filePath:'other.txt',allowDuplicateTab:true})})()`, true);
  await click(main('Edit'));
  if (await evaluate(`!!(${menu('Edit World Map')})`)) throw Error('Map command visible in another document');
  await click(`document.querySelector('.nv-panel-tab[data-nv-panel-tab-id="'+window.__worldTabId+'"] .nv-panel-tab-label')`);
  await click(main('Edit')); await wait(`!!(${menu('Edit World Map')})`, 'map menu after tab return');
  await click(menu('Edit World Map'));
  await wait("!!document.querySelector('[data-world-map-editor] canvas')", 'map after tab return', 80);
  await click("document.querySelector('[data-world-map-editor] .panel-close-btn')");
  await evaluate(`window.__nvOpenPanelTab(window.__worldTabCell,'GraphicalEditor','EditorPanel',{filePath:'world.html',allowDuplicateTab:true})`, true);
  await wait("window.NodevisionState?.currentMode==='HTMLediting'", 'HTML editor');
  await click(main('Edit'));
  if (await evaluate(`!!(${menu('Edit World Map')})`)) throw Error('Map command visible in HTML editor');
  await click("document.querySelector('#workspace')");
  await click(`document.querySelector('.nv-panel-tab[data-nv-panel-tab-id="'+window.__worldTabId+'"] .nv-panel-tab-label')`);
  await evaluate(`(async()=>{window.VRWorldContext.currentWorldDefinition.metadata.creature={};const t=await import('/panels/createToolbar.mjs');t.updateToolbarState({}, {rebuildDropdowns:true})})()`, true);
  await click(main('Edit'));
  if (await evaluate(`!!(${menu('Edit World Map')})`)) throw Error('Map command visible for a creature document');
  await evaluate(`(async()=>{delete window.VRWorldContext.currentWorldDefinition.metadata.creature;const t=await import('/panels/createToolbar.mjs');t.updateToolbarState({}, {rebuildDropdowns:true})})()`, true);
  await evaluate("window.VRWorldContext.movementState.viewPermissions={authoring:false}");
  await click(main('Edit')); await click(menu('Edit World Map'));
  await wait("document.body.textContent.includes('Open an editable world in Virtual World Editing mode')", 'permission explanation', 80);
  if (await evaluate("!!document.querySelector('[data-world-map-editor]')")) throw Error('Map opened despite authoring restriction');
  console.log('PASS: visible toolbar opens, reuses and reopens map; Viewer hides command and Editor restores it; document tab return preserves it; HTML editor and simulated creature context exclude command; denied authoring is reported');
  ws.close();
} finally {
  browser.kill(); await new Promise(resolve => server.close(resolve)); await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

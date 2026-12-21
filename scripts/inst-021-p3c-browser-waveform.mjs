// Exercise the normal WAV editor with synthetic, read-only USB inventory responses.
// No USB endpoint or microphone is opened.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeWav } from '../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { stopBrowser } from './r1/stop-browser.mjs';
import { createUsbWaveformSessions } from '../ApplicationSystem/Instrumentation/UsbWaveformSessions.mjs';
import { createSimulatedTekDpo2004b } from '../ApplicationSystem/Instrumentation/test/SimulatedTekDpo2004b.mjs';

const repo = resolve(fileURLToPath(new URL('..', import.meta.url)));
const temp = await mkdtemp('/tmp/nv-p3a-discovery-');
let server, browser, ws;
const sim = createSimulatedTekDpo2004b({ frames:100000, interval:4e-9, xZero:-.0002, shape:'square', period:4, amplitude:80, yMultiplier:.125, yOffset:3, yZero:1 });
const waveform = createUsbWaveformSessions({ discovery:sim.discovery, makeOpener:sim.makeOpener });
const operations = [];
try {
  await mkdir(join(temp, 'UserSettings'));
  await writeFile(join(temp, 'UserSettings', 'DefaultLayout.json'), JSON.stringify({ workspace: { type: 'row', children: [{ type: 'cell', id: 'FileManager', module: '/PanelInstances/InfoPanels/FileManager.mjs', flex: '0 0 16%' }, { type: 'cell', id: 'FileView', module: '/PanelInstances/ViewPanels/FileView.mjs', flex: '0 0 84%' }] } }));
  await mkdir(join(temp, 'Notebook'));
  await symlink(join(repo, 'ApplicationSystem'), join(temp, 'ApplicationSystem'), 'dir');
  await writeFile(join(temp, 'Notebook', 'discovery-test.wav'), Buffer.from(encodeWav({ sampleRate: 48000, channels: [new Float32Array()] })));
  const probe = createServer(); await new Promise(done => probe.listen(0, '127.0.0.1', done)); const port = probe.address().port; await new Promise(done => probe.close(done));
  const origin = `http://localhost:${port}`;
  server = spawn(process.execPath, ['start-servers.js'], { cwd: repo, env: { ...process.env, NODEVISION_ROOT: temp, HOST: '127.0.0.1', PORT: String(port), NODEVISION_PHP_ENABLED: '0' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => log += chunk);
  for (let i = 0; i < 300; i++) { try { if ((await fetch(origin)).ok) break; } catch {} if (server.exitCode !== null) throw Error(`Server exited: ${log}`); await new Promise(done => setTimeout(done, 100)); if (i === 299) throw Error(`Server did not start: ${log}`); }
  browser = spawn('/opt/brave.com/brave/brave', ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1280,1100', '--use-fake-device-for-media-stream', '--remote-debugging-port=0', `--user-data-dir=${temp}/browser`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((done, fail) => { let output = ''; const timer = setTimeout(() => fail(Error('Brave startup timed out')), 20000); browser.stderr.on('data', chunk => { output += chunk; const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timer); done(match[1]); } }); browser.once('exit', () => fail(Error('Brave exited'))); });
  ws = new WebSocket(endpoint); await new Promise((done, fail) => { ws.onopen = done; ws.onerror = fail; });
  let sequence = 0, inventory = [], requests = 0; const pending = new Map();
  const call = (method, params = {}, sessionId) => new Promise((done, fail) => { const id = ++sequence, timer = setTimeout(() => { pending.delete(id); fail(Error(`${method} timed out`)); }, 30000); pending.set(id, { done, fail, timer }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  ws.onmessage = event => { const message = JSON.parse(event.data), item = pending.get(message.id); if (item) { pending.delete(message.id); clearTimeout(item.timer); message.error ? item.fail(Error(message.error.message)) : item.done(message.result); return; } if (message.method === 'Fetch.requestPaused') void (async () => {
    const request = message.params.request, url = new URL(request.url); let data, status = 200;
    try {
      if (url.pathname.endsWith('/usb-discovery')) { requests++; data = { devices: inventory, status: '' }; }
      else if (request.method === 'POST' && url.pathname.endsWith('/usb-waveform')) { const body = JSON.parse(request.postData); operations.push(body); data = await waveform.create('browser-test-cookie', body); }
      else { const match = url.pathname.match(/\/usb-waveform\/([a-f0-9]{48})(\/cancel)?$/); if (!match) throw Error('Unknown test request'); if (match[2]) { waveform.cancel(match[1], 'browser-test-cookie'); data = { ok: true }; } else data = waveform.status(match[1], 'browser-test-cookie'); }
    } catch (error) { status = 400; data = { error: error.message }; }
    const body = Buffer.from(JSON.stringify(data)).toString('base64'); await call('Fetch.fulfillRequest', { requestId: message.params.requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Cache-Control', value: 'no-store' }], body }, message.sessionId);
  })().catch(error => process.stderr.write(`Intercept failed: ${error.message}\n`)); };
  const root = (await call('Target.getTargets')).targetInfos.find(target => target.type === 'page'), session = (await call('Target.attachToTarget', { targetId: root.targetId, flatten: true })).sessionId;
  await call('Runtime.enable', {}, session); await call('Page.enable', {}, session);
  await call('Page.addScriptToEvaluateOnNewDocument', { source: `window.__scopeAxisLabels=[];const original=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(text,...args){if(this.canvas.closest('[data-wav-scope-preview]'))window.__scopeAxisLabels.push(String(text));return original.call(this,text,...args)};` }, session);
  await call('Page.navigate', { url: origin }, session);
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, session); if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result.value; };
  const wait = async (expression, label) => { for (let i = 0; i < 400; i++) { const value = await evaluate(expression).catch(() => null); if (value) return value; await new Promise(done => setTimeout(done, 50)); } throw Error(`Timed out: ${label}`); };
  const click = async selector => { const point = await evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});if(!b||b.disabled||b.hidden)throw Error('Unavailable control');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`); for (const type of ['mousePressed', 'mouseReleased']) await call('Input.dispatchMouseEvent', { type, ...point, button: 'left', clickCount: 1 }, session); };
  await wait("document.querySelector('#login-form')", 'login'); await new Promise(done => setTimeout(done, 700));
  await click('#login-form [name=username]'); await call('Input.insertText', { text: 'admin' }, session); await click('#login-form [name=password]'); await call('Input.insertText', { text: 'admin' }, session); await click('#login-form button[type=submit]');
  await wait("document.querySelector('#app-shell')&&!document.querySelector('#app-shell').classList.contains('hidden')", 'signed in'); await new Promise(done => setTimeout(done, 3000));
  const realInventory = await evaluate("(async()=>{const r=await fetch('/api/instrumentation/usb-discovery',{cache:'no-store'});return {status:r.status,body:await r.json()}})()");
  assert.equal(realInventory.status, 200, 'normal startup must expose the authenticated discovery route'); assert.ok(Array.isArray(realInventory.body.devices));
  assert.doesNotMatch(JSON.stringify(realInventory.body), /\/dev\/|\/sys\//, 'device paths must not leave the server');
  const realWaveform = await evaluate("(async()=>{const r=await fetch('/api/instrumentation/usb-waveform',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});return {status:r.status,body:await r.json()}})()");
  assert.equal(realWaveform.status,409,'normal startup must register the authenticated waveform route and reject malformed requests');
  await call('Fetch.enable', { patterns: [{ urlPattern: '*/api/instrumentation/usb-discovery', requestStage: 'Request' }, { urlPattern: '*/api/instrumentation/usb-waveform*', requestStage: 'Request' }] }, session);
  await wait("document.querySelector('#file-list a.file')", 'file manager'); await click('#file-list a.file[data-full-path$="discovery-test.wav"]');
  await click('#global-toolbar [data-heading="Edit"] > button'); await wait("document.querySelector('[data-heading=\"Graphical Editing\"] > button')", 'graphical editing'); await click('[data-heading="Graphical Editing"] > button'); await wait("document.querySelector('[data-nv-wav-editor]')", 'WAV editor');
  await click('#global-toolbar [data-heading="Edit"] > button'); await click('[data-heading="Record Signal"] > button');
  await wait("(()=>{const b=document.querySelector('[data-wav-action=refresh-usb]');return b&&!b.disabled})()", 'initial discovery');
  for (let i = 0; i < 100 && requests === 0; i++) await new Promise(done => setTimeout(done, 50));
  assert.ok(requests > 0, 'opening Record Signal must request inventory');
  const token = sim.selectionId;
  inventory = [{ id:`usbtmc-${token}`, instanceId:`usbtmc-discovery:${token}`, name:'Synthetic Tektronix DPO2004B', origin:'physical', availability:'needs-enrollment', connection:'connected', authorization:'unknown', adapterImplemented:false, channels:[], diagnostic:'Synthetic USBTMC fixture.' }];
  await wait("!document.querySelector('[data-wav-action=refresh-usb]').disabled", 'input refresh available');
  await click('[data-wav-action=refresh-usb]');
  await wait("[...document.querySelector('[data-wav-field=source]').options].some(o=>o.textContent.includes('Synthetic Tektronix'))", 'synthetic scope');
  await click('[data-wav-field=source]');
  await call('Input.dispatchKeyEvent', { type:'keyDown', key:'End', code:'End', windowsVirtualKeyCode:35 }, session);
  await call('Input.dispatchKeyEvent', { type:'keyUp', key:'End', code:'End', windowsVirtualKeyCode:35 }, session);
  await call('Input.dispatchKeyEvent', { type:'keyDown', key:'Enter', code:'Enter', windowsVirtualKeyCode:13 }, session);
  await call('Input.dispatchKeyEvent', { type:'keyUp', key:'Enter', code:'Enter', windowsVirtualKeyCode:13 }, session);
  assert.equal(await evaluate("document.querySelector('[data-wav-field=source]').value"), inventory[0].id);
  await wait("(()=>{let b=document.querySelector('[data-wav-action=inspect-waveform]');return b&&!b.hidden&&!b.disabled})()", 'inspect enabled');
  assert.equal(await evaluate("document.querySelector('[data-wav-action=acquire-waveform]').disabled"), true);
  const findReview = async (exclude) => { for (let i=0;i<200;i++) { const target = (await call('Target.getTargets')).targetInfos.find(t=>t.targetId!==exclude&&t.url.startsWith('http://nodevision-instrument-')&&t.url.includes('/session/')); if (target) return target; await new Promise(done=>setTimeout(done,100)); } throw Error('Review window did not open'); };
  const attachReview = async target => { const targetSession = (await call('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId; await call('Runtime.enable',{},targetSession); await call('Page.enable',{},targetSession); return targetSession; };
  const reviewEval = async (review, expression) => { const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},review); if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value; };
  const reviewWait = async (review,expression) => { for(let i=0;i<400;i++){const value=await reviewEval(review,expression).catch(()=>null);if(value)return value;await new Promise(done=>setTimeout(done,50));}throw Error(`Review timed out: ${expression}`); };
  const reviewClick = async (review, selector) => { await call('Page.bringToFront',{},review);const point=await reviewEval(review,`(()=>{const b=document.querySelector(${JSON.stringify(selector)});if(!b||b.disabled||b.hidden)throw Error('Review control unavailable');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1},review); };
  await click('[data-wav-action=inspect-waveform]');
  let target = await findReview(), review = await attachReview(target);
  await reviewWait(review,"document.querySelector('#approve')&&!document.querySelector('#approve').disabled");
  assert.equal(sim.opened,0,'proposal alone must not open instrument');
  await reviewClick(review,'#approve'); await call('Page.bringToFront',{},session);
  await wait("document.querySelector('[data-wav-recording=scope-details]').textContent.includes('100000 samples')", 'inspection metadata');
  assert.equal(sim.commands.includes('CURVE?'), false, 'inspection must not transfer samples');
  assert.equal(await evaluate("document.querySelector('[data-wav-action=acquire-waveform]').disabled"), false);
  const previousTarget = target.targetId; await click('[data-wav-action=acquire-waveform]'); target = await findReview(previousTarget); review = await attachReview(target);
  await reviewWait(review,"document.querySelector('#approve')&&!document.querySelector('#approve').disabled");
  assert.equal(sim.commands.includes('CURVE?'),false,'acquisition requires separate authorization');
  await reviewClick(review,'#approve');
  await reviewWait(review,"document.querySelector('#release')&&!document.querySelector('#release').hidden&&!document.querySelector('#release').disabled");
  assert.equal(await evaluate("!!document.querySelector('[data-wav-scope-preview]')"),false,'samples must not reach workspace before release');
  assert.ok(sim.commands.includes('CURVE?'));
  await reviewClick(review,'#release'); await call('Page.bringToFront',{},session);
  await wait("document.querySelector('[data-wav-scope-preview]')", 'calibrated preview');
  const description = await evaluate("document.querySelector('[data-wav-scope-preview]').textContent");
  assert.match(description,/100000 samples/); assert.match(description,/4e-9 s/); assert.match(description,/-0.0002 s/); assert.match(description,/voltage in V/);
  try { await wait("window.__scopeAxisLabels.some(t=>t.endsWith(' µs'))&&window.__scopeAxisLabels.some(t=>t.endsWith(' V'))",'time and voltage axes'); }
  catch (error) { throw Error(`${error.message}: ${JSON.stringify(await evaluate("({labels:window.__scopeAxisLabels.slice(-20),rect:document.querySelector('[data-wav-scope-preview] canvas').getBoundingClientRect().toJSON()})"))}`); }
  const labels = await evaluate('window.__scopeAxisLabels');
  assert.ok(labels.includes('-200 µs') && labels.includes('200 µs'),'time axis must span the reported 4 ns sample interval and origin');
  const rendered = await evaluate(`(()=>{const c=document.querySelector('[data-wav-scope-preview] canvas'), d=c.getContext('2d').getImageData(0,0,c.width,c.height).data, scale=window.devicePixelRatio||1; let count=0,min=Infinity,max=-Infinity; for(let y=10*scale;y<200*scale;y++)for(let x=65*scale;x<c.width;x++){const i=(Math.floor(y)*c.width+Math.floor(x))*4;if(d[i+1]>120&&d[i+1]>d[i]*1.3&&d[i+1]>d[i+2]*1.3){count++;min=Math.min(min,y);max=Math.max(max,y);}}return {count,span:max-min};})()`);
  assert.ok(rendered.count>100 && rendered.span>40,'a square trace must produce visible calibrated voltage extent');
  for (const action of ['Zoom time in','Pan right','Fit time','Zoom amplitude in','Fit amplitude']) assert.ok(await evaluate(`!!document.querySelector('[data-wav-scope-preview] [data-waveform-action="${action}"]')`),`${action} must be available`);
  const labelsBefore = await evaluate('window.__scopeAxisLabels.length');
  await click('[data-wav-scope-preview] [data-waveform-action="Zoom time in"]');
  await wait(`window.__scopeAxisLabels.length>${labelsBefore}`, 'zoom redraw');
  assert.equal(await evaluate("document.querySelector('[data-wav-action=acquire-waveform]').disabled"),true,'the one-use inspection cannot authorize a second capture');
  assert.equal(operations.length,2); assert.equal(operations[0].operation,'inspect'); assert.equal(operations[1].operation,'acquire'); assert.equal(operations[0].documentId,operations[1].documentId); assert.equal(operations[0].documentRevision,operations[1].documentRevision);
  assert.ok(sim.commands.every(command=>command.endsWith('?')),'scope configuration must not be changed');
  assert.equal(sim.opened,sim.closed,'all instrument handles closed');
  console.log('NV_P3C_USB_WAVEFORM',JSON.stringify({inspection:true,separateAcquisition:true,release:true,samples:100000,interval:4e-9,calibratedPreview:true,axes:true,navigation:true,readOnly:true,cleanup:true}));
} finally { ws?.close(); await stopBrowser(browser); await waveform.dispose(); await stopBrowser(server); await rm(temp, { recursive:true, force:true, maxRetries:8, retryDelay:200 }); }

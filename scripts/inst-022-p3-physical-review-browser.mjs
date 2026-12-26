// Exercise the normal WAV editor with synthetic, read-only USB inventory responses.
// No USB endpoint or microphone is opened.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeWav } from '../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { stopBrowser } from './r1/stop-browser.mjs';
import { createUsbWaveformSessions } from '../ApplicationSystem/Instrumentation/UsbWaveformSessions.mjs';
import { createUsbIdentificationSessions } from '../ApplicationSystem/Instrumentation/UsbIdentificationSessions.mjs';
import { createUsbAfgOutputSessions } from '../ApplicationSystem/Instrumentation/UsbAfgOutputSessions.mjs';
import { createSimulatedTekAfg3102Transport } from '../ApplicationSystem/Instrumentation/SimulatedTekAfg3102Transport.mjs';
import { createSimulatedTekDpo2004b } from '../ApplicationSystem/Instrumentation/test/SimulatedTekDpo2004b.mjs';

const repo = resolve(fileURLToPath(new URL('..', import.meta.url)));
const temp = await mkdtemp('/tmp/nv-p3a-discovery-');
let server, browser, ws;
const sim = createSimulatedTekDpo2004b({ frames:10000, recordLength:10000, transferEncoding:'ASCII', interval:4e-9, xZero:-.00002, shape:'square', period:4, amplitude:80, yMultiplier:.125, yOffset:3, yZero:1 });
const waveform = createUsbWaveformSessions({ discovery:sim.discovery, makeOpener:sim.makeOpener });
const identification = createUsbIdentificationSessions({ discovery:sim.discovery, makeOpener:sim.makeOpener });
const afgInspection = createUsbIdentificationSessions({ discovery:sim.discovery, makeOpener:sim.makeOpener, operation:'afg-inspection' });
const afgDevice=createSimulatedTekAfg3102Transport();
const output=createUsbAfgOutputSessions({discovery:sim.discovery,identification,makeOpener:({allowAfgOutput,authorize})=>async()=>{assert.equal(allowAfgOutput,true);assert.equal(authorize(),true);return afgDevice.open();}});
const operations = [], released = [];
try {
  await mkdir(join(temp, 'UserSettings'));
  await writeFile(join(temp, 'UserSettings', 'DefaultLayout.json'), JSON.stringify({ workspace: { type: 'row', children: [{ type: 'cell', id: 'FileManager', module: '/PanelInstances/InfoPanels/FileManager.mjs', flex: '0 0 16%' }, { type: 'cell', id: 'FileView', module: '/PanelInstances/ViewPanels/FileView.mjs', flex: '0 0 84%' }] } }));
  await mkdir(join(temp, 'Notebook'));
  await symlink(join(repo, 'ApplicationSystem'), join(temp, 'ApplicationSystem'), 'dir');
  await writeFile(join(temp, 'Notebook', 'discovery-test.wav'), Buffer.from(encodeWav({ sampleRate: 48000, channels: [Float32Array.from({length:4800},(_,i)=>0.25*Math.sin(2*Math.PI*i/100))] })));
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
      else if (request.method === 'POST' && url.pathname.endsWith('/usb-identification')) { const body = JSON.parse(request.postData); data = await identification.create('browser-test-cookie', body.id, body.instanceId); }
      else if (url.pathname.includes('/usb-identification/')) { const match = url.pathname.match(/\/usb-identification\/([a-f0-9]{48})(\/cancel)?$/); if (!match) throw Error('Unknown identification request'); if (match[2]) { identification.cancel(match[1], 'browser-test-cookie'); data = { ok:true }; } else data = identification.status(match[1], 'browser-test-cookie'); }
      else if (request.method === 'POST' && url.pathname.endsWith('/usb-afg-inspection')) { const body=JSON.parse(request.postData); data=await afgInspection.create('browser-test-cookie',body.id,body.instanceId); }
      else if (url.pathname.includes('/usb-afg-inspection/')) { const match=url.pathname.match(/\/usb-afg-inspection\/([a-f0-9]{48})(\/cancel)?$/); if(!match)throw Error('Unknown inspection request'); if(match[2]){afgInspection.cancel(match[1],'browser-test-cookie');data={ok:true};}else data=afgInspection.status(match[1],'browser-test-cookie'); }
      else if (request.method === 'POST' && url.pathname.endsWith('/usb-afg-output')) { data=await output.create('browser-test-cookie',JSON.parse(request.postData)); }
      else if (url.pathname.includes('/usb-afg-output/')) { const match=url.pathname.match(/\/usb-afg-output\/([a-f0-9]{48})(\/(?:cancel|heartbeat))?$/); if(!match)throw Error('Unknown output request');if(match[2]==='/cancel')data={ok:true,...await output.cancel(match[1],'browser-test-cookie')};else if(match[2]==='/heartbeat')data=output.heartbeat(match[1],'browser-test-cookie',JSON.parse(request.postData));else data=output.status(match[1],'browser-test-cookie'); }
      else if (request.method === 'POST' && url.pathname.endsWith('/usb-waveform')) { const body = JSON.parse(request.postData); operations.push(body); data = await waveform.create('browser-test-cookie', body); }
      else { const match = url.pathname.match(/\/usb-waveform\/([a-f0-9]{48})(\/cancel)?$/); if (!match) throw Error('Unknown test request'); if (match[2]) { waveform.cancel(match[1], 'browser-test-cookie'); data = { ok: true }; } else { data = waveform.status(match[1], 'browser-test-cookie'); if (data.state === 'completed' && data.result?.raw) { const { raw, samples, metadata } = data.result; assert.equal(raw.length,10000); assert.equal(samples.length,10000); for (let i=0;i<raw.length;i++) { const expected = i % 4 < 2 ? 80 : -80; assert.equal(raw[i],expected); assert.equal(samples[i],(expected-3)*.125+1); } assert.equal(metadata.xIncrement,4e-9); released.push(true); } } }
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
  const realInspection = await evaluate("(async()=>{const r=await fetch('/api/instrumentation/usb-afg-inspection',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});return {status:r.status,body:await r.json()}})()");
  assert.equal(realInspection.status,409,'normal startup must register the inspection route and reject malformed requests');
  await call('Fetch.enable', { patterns: [{ urlPattern: '*/api/instrumentation/usb-discovery', requestStage: 'Request' }, { urlPattern: '*/api/instrumentation/usb-identification*', requestStage: 'Request' }, { urlPattern: '*/api/instrumentation/usb-afg-inspection*', requestStage: 'Request' }, { urlPattern: '*/api/instrumentation/usb-waveform*', requestStage: 'Request' }, { urlPattern: '*/api/instrumentation/usb-afg-output*', requestStage: 'Request' }] }, session);
  const token = sim.selectionId;
  sim.setReply('*IDN?', 'TEKTRONIX,AFG3102,SIMULATED,SCPI:99.0 FV:2.0');
  inventory = [{ id:`usbtmc-${token}`, instanceId:`usbtmc-discovery:${token}`, name:'Synthetic USB instrument', origin:'physical', availability:'needs-enrollment', channels:[], diagnostic:'Synthetic USBTMC fixture.' }];
  await wait("document.querySelector('#file-list a.file')", 'file manager'); await click('#file-list a.file[data-full-path$="discovery-test.wav"]');
  await click('#global-toolbar [data-heading="Edit"] > button'); await click('[data-heading="Graphical Editing"] > button'); await wait("document.querySelector('[data-nv-wav-editor]')", 'WAV editor');
  await click('#global-toolbar [data-heading="View"] > button'); await click('[data-heading="Play Signal"] > button');
  await wait("[...document.querySelector('[data-wav-play-field=device]').options].some(o=>o.textContent.includes('Synthetic USB instrument'))", 'candidate output');
  await click('[data-wav-play-field=device]');
  for (const [key,code,num] of [['End','End',35],['ArrowUp','ArrowUp',38],['ArrowUp','ArrowUp',38],['Enter','Enter',13]]) for (const type of ['keyDown','keyUp']) await call('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:num},session);
  assert.equal(await evaluate("document.querySelector('[data-wav-play-field=device]').value"), inventory[0].id);
  assert.equal(sim.opened,0,'discovery and selection must not open the device');
  assert.equal(await evaluate("document.querySelector('[data-wav-play-action=play]').hidden"),true);
  await click('[data-wav-play-action=identify]');
  let target;
  for(let i=0;i<200;i++){target=(await call('Target.getTargets')).targetInfos.find(t=>t.url.startsWith('http://nodevision-instrument-')&&t.url.includes('/session/'));if(target)break;await new Promise(done=>setTimeout(done,100));}
  assert.ok(target,'protected review must open');
  const review=(await call('Target.attachToTarget',{targetId:target.targetId,flatten:true})).sessionId;
  await call('Runtime.enable',{},review);await call('Page.enable',{},review);
  const revEval=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},review);if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;};
  for(let i=0;i<200&&!await revEval("document.querySelector('#approve')&&!document.querySelector('#approve').disabled").catch(()=>false);i++)await new Promise(done=>setTimeout(done,50));
  assert.equal(sim.opened,0,'a proposed identification is not authorization');
  await call('Page.bringToFront',{},review);
  const point=await revEval("(()=>{const b=document.querySelector('#approve'),r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
  for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1},review);
  await call('Page.bringToFront',{},session);
  await wait("document.querySelector('[data-wav-playback=instrument-info]').textContent.includes('AFG3102 identified')",'identified instrument');
  assert.deepEqual(sim.commands,['*IDN?']); assert.equal(sim.opened,1); assert.equal(sim.closed,1);
  for(const n of [1,2])for(const [query,value] of Object.entries({[`OUTP${n}:STAT?`]:'0',[`SOUR${n}:FUNC?`]:'SIN',[`SOUR${n}:FREQ?`]:'1000',[`SOUR${n}:VOLT?`]:'1',[`SOUR${n}:VOLT:UNIT?`]:'VPP',[`SOUR${n}:VOLT:OFFS?`]:'0',[`OUTP${n}:IMP?`]:'50'}))sim.setReply(query,value);
  await click('[data-wav-play-action=inspect]');
  let inspectTarget; for(let i=0;i<200;i++){inspectTarget=(await call('Target.getTargets')).targetInfos.find(t=>t.targetId!==target.targetId&&t.url.startsWith('http://nodevision-instrument-')&&t.url.includes('/session/'));if(inspectTarget)break;await new Promise(done=>setTimeout(done,100));}
  assert.ok(inspectTarget); const inspectReview=(await call('Target.attachToTarget',{targetId:inspectTarget.targetId,flatten:true})).sessionId; await call('Runtime.enable',{},inspectReview); await call('Page.enable',{},inspectReview);
  const inspectEval=async expression=>(await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},inspectReview)).result.value;
  for(let i=0;i<200&&!await inspectEval("document.querySelector('#approve')&&!document.querySelector('#approve').disabled").catch(()=>false);i++)await new Promise(done=>setTimeout(done,50));
  assert.equal(sim.opened,1,'inspection requires a separate approval'); await call('Page.bringToFront',{},inspectReview);
  const pt=await inspectEval("(()=>{const r=document.querySelector('#approve').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
  for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,...pt,button:'left',clickCount:1},inspectReview);
  await call('Page.bringToFront',{},session); await wait("document.querySelector('[data-wav-playback=instrument-info]').textContent.includes('CH2: output OFF')",'configuration inspection');
  assert.equal(sim.opened,2); assert.equal(sim.closed,2); assert.ok(sim.commands.every(command=>command.endsWith('?')));
  await wait("document.querySelector('[data-wav-playback=afg-simulation]')&&!document.querySelector('[data-wav-playback=afg-simulation]').hidden",'physical AFG controls');
  await click('[data-afg-action=preview]');await wait("!document.querySelector('[data-afg-action=review]').disabled",'physical preview');
  assert.equal(afgDevice.commands.length,0,'preview must not open or command the instrument');
  await click('[data-afg-action=review]');let outTarget;
  for(let i=0;i<200;i++){outTarget=(await call('Target.getTargets')).targetInfos.find(t=>t.targetId!==target.targetId&&t.targetId!==inspectTarget.targetId&&t.url.startsWith('http://nodevision-instrument-')&&t.url.includes('/session/'));if(outTarget)break;await new Promise(done=>setTimeout(done,100));}
  assert.ok(outTarget,'physical output review opens');const out=(await call('Target.attachToTarget',{targetId:outTarget.targetId,flatten:true})).sessionId;await call('Runtime.enable',{},out);await call('Page.enable',{},out);
  const oe=async expression=>(await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},out)).result.value;
  const ow=async expression=>{for(let i=0;i<400;i++){if(await oe(expression).catch(()=>false))return;await new Promise(done=>setTimeout(done,50));}throw Error('Output review timed out: '+expression+' '+await oe('document.body.innerText').catch(()=>''));};
  const oc=async selector=>{await call('Page.bringToFront',{},out);const p=await oe(`(()=>{const b=document.querySelector(${JSON.stringify(selector)}),r=b.getBoundingClientRect();if(b.disabled)throw Error('disabled');return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,...p,button:'left',clickCount:1},out);};
  await ow("document.querySelector('#upload')&&!document.querySelector('#upload').disabled");assert.equal(afgDevice.commands.length,0,'proposal requires approval');
  await oc('#upload');await ow("!document.querySelector('#configure').disabled");assert.equal(afgDevice.snapshot().channels[0].enabled,false);
  await oc('#configure');await ow("!document.querySelector('#enable').disabled");assert.equal(afgDevice.snapshot().channels[0].enabled,false);
  await oc('#enable');await ow("!document.querySelector('#disable').disabled");assert.equal(afgDevice.snapshot().channels[0].enabled,true);
  await oc('#disable');await ow("document.querySelector('#status').textContent.includes('disabled and readback verified')");assert.equal(afgDevice.snapshot().channels[0].enabled,false);
  await call('Page.bringToFront',{},session);await click('[data-afg-action=disable]');await wait("document.querySelector('[data-wav-playback=status]').textContent.includes('shutdown confirmed')",'physical session close');
  console.log('NV_INST022_P3_PHYSICAL_REVIEW_SIM '+JSON.stringify({identification:true,protectedUpload:true,protectedConfiguration:true,protectedEnable:true,shutdown:true,noPhysicalDevice:true}));
} finally { ws?.close(); await stopBrowser(browser); await output.dispose(); await identification.dispose(); await afgInspection.dispose(); await waveform.dispose(); await stopBrowser(server); await rm(temp, { recursive:true, force:true, maxRetries:8, retryDelay:200 }); }

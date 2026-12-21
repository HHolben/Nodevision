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
import { createUsbIdentificationSessions } from '../ApplicationSystem/Instrumentation/UsbIdentificationSessions.mjs';

const repo = resolve(fileURLToPath(new URL('..', import.meta.url)));
const temp = await mkdtemp('/tmp/nv-p3a-discovery-');
let server, browser, ws;
const endpointDevice = { driver: 'usbtmc', vendor: '0699', product: '0401', deviceNumber: 'synthetic-only', manufacturer: 'Tektronix', model: 'DPO2004B' };
let operations = [], selectedEndpoint;
const identification = createUsbIdentificationSessions({ discovery: { async resolve(id) { selectedEndpoint = id; return endpointDevice; } }, makeOpener: () => async () => ({
  async write(bytes) { operations.push(new TextDecoder().decode(bytes)); },
  async read() { return new TextEncoder().encode('TEKTRONIX,DPO2004B,C012345,CF:91.1CT FV:v1.0\n'); },
  async close() { operations.push('close'); }
}) });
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
      else if (request.method === 'POST' && url.pathname.endsWith('/usb-identification')) { const body = JSON.parse(request.postData); data = await identification.create('browser-test-cookie', body.id, body.instanceId); }
      else { const match = url.pathname.match(/\/usb-identification\/([a-f0-9]{48})(\/cancel)?$/); if (!match) throw Error('Unknown test request'); if (match[2]) { identification.cancel(match[1], 'browser-test-cookie'); data = { ok: true }; } else data = identification.status(match[1], 'browser-test-cookie'); }
    } catch (error) { status = 400; data = { error: error.message }; }
    const body = Buffer.from(JSON.stringify(data)).toString('base64'); await call('Fetch.fulfillRequest', { requestId: message.params.requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Cache-Control', value: 'no-store' }], body }, message.sessionId);
  })().catch(error => process.stderr.write(`Intercept failed: ${error.message}\n`)); };
  const root = (await call('Target.getTargets')).targetInfos.find(target => target.type === 'page'), session = (await call('Target.attachToTarget', { targetId: root.targetId, flatten: true })).sessionId;
  await call('Runtime.enable', {}, session); await call('Page.enable', {}, session);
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
  await call('Fetch.enable', { patterns: [{ urlPattern: '*/api/instrumentation/usb-discovery', requestStage: 'Request' }, { urlPattern: '*/api/instrumentation/usb-identification*', requestStage: 'Request' }] }, session);
  await wait("document.querySelector('#file-list a.file')", 'file manager'); await click('#file-list a.file[data-full-path$="discovery-test.wav"]');
  await click('#global-toolbar [data-heading="Edit"] > button'); await wait("document.querySelector('[data-heading=\"Graphical Editing\"] > button')", 'graphical editing'); await click('[data-heading="Graphical Editing"] > button'); await wait("document.querySelector('[data-nv-wav-editor]')", 'WAV editor');
  await click('#global-toolbar [data-heading="Edit"] > button'); await click('[data-heading="Record Signal"] > button');
  await wait("(()=>{const b=document.querySelector('[data-wav-action=refresh-usb]');return b&&!b.disabled})()", 'initial discovery');
  for (let i = 0; i < 100 && requests === 0; i++) await new Promise(done => setTimeout(done, 50));
  assert.ok(requests > 0, 'opening Record Signal must request inventory');
  const item = (letter, name, diagnostic) => ({ id: `usbtmc-${letter.repeat(48)}`, instanceId: `usbtmc-discovery:${letter.repeat(48)}`, name, origin: 'physical', availability: 'needs-enrollment', connection: 'connected', authorization: 'unknown', adapterImplemented: false, channels: [], diagnostic });
  inventory = [item('a', 'Synthetic Tektronix scope', 'USBTMC driver detected. Device permissions do not allow read/write access.'), item('b', 'Synthetic Tektronix scope', 'USBTMC driver detected. Device access has not been verified.')];
  const refresh = async () => { await wait("!document.querySelector('[data-wav-action=refresh-usb]').disabled", 'refresh available'); const count = requests; await click('[data-wav-action=refresh-usb]'); for (let i = 0; i < 100 && requests === count; i++) await new Promise(done => setTimeout(done, 50)); assert.ok(requests > count, 'refresh must fetch inventory'); await wait("!document.querySelector('[data-wav-action=refresh-usb]').disabled", 'input refresh complete'); };
  await refresh(); await wait("[...document.querySelector('[data-wav-field=source]').options].some(o=>o.textContent.includes('Synthetic Tektronix scope'))", 'first USB candidate');
  const options = await evaluate("[...document.querySelector('[data-wav-field=source]').options].map(o=>({text:o.textContent,disabled:o.disabled,discovery:o.dataset.discoveryOnly}))");
  assert.ok(options.some(o => o.text.includes('Synthetic Tektronix scope (USB instrument 1)') && !o.disabled) && options.some(o => o.text.includes('Synthetic Tektronix scope (USB instrument 2)') && !o.disabled)); assert.ok(options.some(o => o.discovery === 'true'), 'microphone inventory remains available');
  const select = '[data-wav-field=source]'; await click(select); await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'End', code: 'End', windowsVirtualKeyCode: 35 }, session); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'End', code: 'End', windowsVirtualKeyCode: 35 }, session); await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, session); await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, session);
  const selected = await evaluate("document.querySelector('[data-wav-field=source]').value"); assert.ok(inventory.some(device => device.id === selected), 'a USB candidate can be selected');
  assert.equal(await evaluate("document.querySelector('[data-wav-action=start]').disabled"), true, 'selection does not authorize acquisition');
  assert.match(await evaluate("document.querySelector('[data-wav-recording=device-status]').textContent"), /Instrument detected|instrument detected/);
  assert.match(await evaluate("document.querySelector('[data-wav-recording=device-diagnostics]').textContent"), /USBTMC driver detected/);
  const identifyButton = '[data-wav-action=identify-usb]';
  await wait(`(()=>{const b=document.querySelector("${identifyButton}"); return b&&!b.hidden&&!b.disabled})()`, 'identify control');
  await click(identifyButton);
  let reviewTarget;
  for (let i=0; i<200; i++) { reviewTarget = (await call('Target.getTargets')).targetInfos.find(target => target.url.startsWith('http://nodevision-instrument-') && target.url.includes('/session/')); if (reviewTarget) break; await new Promise(done => setTimeout(done, 100)); }
  assert.ok(reviewTarget, 'actual isolated review tab must open');
  const review = (await call('Target.attachToTarget', { targetId: reviewTarget.targetId, flatten: true })).sessionId;
  await call('Runtime.enable', {}, review); await call('Page.enable', {}, review);
  const inReview = async expression => { const value = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, review); if (value.exceptionDetails) throw Error(value.exceptionDetails.exception?.description || value.exceptionDetails.text); return value.result.value; };
  for (let i=0; i<100 && !await inReview("document.querySelector('#approve') && !document.querySelector('#approve').disabled"); i++) await new Promise(done => setTimeout(done, 100));
  assert.equal(await inReview("document.querySelector('#approve').disabled"), false, 'independent review is ready');
  await inReview("document.querySelector('#approve').click()"); await new Promise(done => setTimeout(done, 300));
  assert.deepEqual(operations, [], 'untrusted synthetic click cannot approve');
  const crossOrigin = await evaluate(`fetch(${JSON.stringify(reviewTarget.url + 'api')}, {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({action:'approve'})}).then(r=>r.status).catch(()=> 'blocked')`);
  assert.equal(crossOrigin, 'blocked', 'workspace cannot invoke isolated approval'); assert.deepEqual(operations, []);
  await call('Page.bringToFront', {}, review);
  const point = await inReview("(()=>{const b=document.querySelector('#approve');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()");
  for (const type of ['mousePressed','mouseReleased']) await call('Input.dispatchMouseEvent', { type, ...point, button:'left', clickCount:1 }, review);
  await call('Page.bringToFront', {}, session);
  const result = await wait("(()=>{const t=document.querySelector('[data-wav-recording=instrument-identification]').textContent;return t.includes('DPO2004B')&&t})()", 'identification result');
  assert.match(result, /Manufacturer: TEKTRONIX/); assert.match(result, /Model: DPO2004B/); assert.match(result, /Serial number: C012345/); assert.match(result, /Firmware: CF:91.1CT FV:v1.0/);
  assert.deepEqual(operations, ['*IDN?\n', 'close']); assert.equal(`usbtmc-${selectedEndpoint}`, selected);
  assert.equal(await evaluate("document.querySelector('[data-wav-action=start]').disabled"), true, 'identification does not authorize acquisition');
  assert.match(await evaluate("document.querySelector('[data-wav-recording=device-status]').textContent"), /acquisition requires a separate approval/i);
  assert.equal(await evaluate("document.querySelector('[data-wav-action=start]').hidden"), true, 'unavailable USB input does not display microphone recording controls');
  await click(select);
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 }, session);
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 }, session);
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, session);
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }, session);
  assert.notEqual(await evaluate("document.querySelector('[data-wav-field=source]').value"), selected, 'selecting another device switches the source');
  assert.equal(await evaluate("document.querySelector('[data-wav-recording=instrument-identification]').textContent"), '', 'identification is not transferred to another instrument');
  assert.doesNotMatch(await evaluate("document.querySelector('[data-wav-recording=device-status]').textContent"), /Instrument identified/);
  const info = await evaluate("document.querySelector('[data-wav-recording=status]').textContent"), status = await evaluate("document.querySelector('[data-wav-recording=device-status]').textContent");
  assert.doesNotMatch(info + status, /USBTMC driver detected/); // Hardware details occur only in diagnostics.
  await refresh();
  assert.equal(await evaluate("document.querySelector('[data-wav-recording=instrument-identification]').textContent"), '', 'refresh clears a prior identification result');
  assert.doesNotMatch(await evaluate("document.querySelector('[data-wav-recording=device-status]').textContent"), /Instrument identified/);
  console.log('NV_P3B_USB_IDENTIFICATION', JSON.stringify({ workspace: 'ordinary WAV editor', separatedOrigin: true, untrustedClickRejected: true, crossOriginDenied: true, trustedClick: true, selectedDevice: true, idnOnly: true, closed: true, manufacturer: true, model: true, serial: true, firmware: true }));
} finally { ws?.close(); await stopBrowser(browser); await identification.dispose(); await stopBrowser(server); await rm(temp, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }); }

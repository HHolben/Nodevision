// Nodevision/scripts/test-wav-rec7-workspace.mjs
// This script tests simulated WAV editing against a disposable authenticated Nodevision server and Notebook.
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCarolFixture } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCarolFixture.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = await fs.mkdtemp('/tmp/nv-wav-rec7-'); process.env.NODEVISION_ROOT = temp;
let server, browser, nativeServer, nativeService, nativeUsb, nativeClient, nativeMic, nativeTek, createNativeClient;
const editorClients = new Map();
const fixtureSockets = new Set();
try {
  await fs.mkdir(path.join(temp, 'Notebook'), { recursive: true });
  await fs.writeFile(path.join(temp, 'Notebook', 'rec7-unrelated.mid'), Buffer.from(createCarolFixture()));
  await fs.copyFile(path.join(repo, 'docs/artifacts/midi-m1e2-letter.pdf'), path.join(temp, 'Notebook', 'rec7-unrelated.pdf'));
  const fixture = await fs.readFile(path.join(repo, 'scripts/test-family-production-browser.mjs'), 'utf8');
  const epub = fixture.match(/book\.epub'\), Buffer\.from\('([^']+)', 'base64'\)/)?.[1];
  if (!epub) throw Error('Existing EPUB browser fixture unavailable');
  await fs.writeFile(path.join(temp, 'Notebook', 'rec7-unrelated.epub'), Buffer.from(epub, 'base64'));
  const { default: createApp } = await import('../ApplicationSystem/server.mjs');
  const app = await createApp({ runtimeRoot: temp, applicationSystemRoot: path.join(repo, 'ApplicationSystem'), nodeModulesDir: path.join(repo, 'ApplicationSystem/node_modules'), host: '127.0.0.1', port: 0 });
  let testCatalog, testSoundEditor;
  const nativeFixture = process.env.NV_WAV_USB_NATIVE_FIXTURE === '1';
  const nativeEnrollmentFixture = process.env.NV_WAV_NATIVE_ENROLL_FIXTURE === '1';
  const nativeReleaseFixture = process.env.NV_WAV_NATIVE_RELEASE_FIXTURE === '1';
  const nativeEditorFixture = process.env.NV_WAV_NATIVE_EDITOR_FIXTURE === '1' || nativeEnrollmentFixture || nativeReleaseFixture;
  const includeSimulations = process.env.NV_WAV_INCLUDE_SIMULATIONS === '1';
  if (process.env.NV_WAV_USB_DISCOVERY_FIXTURE === '1' || nativeFixture || nativeEditorFixture || includeSimulations) {
    const source = await fs.readFile(path.join(repo, 'ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/SoundFamilyEditor.mjs'), 'utf8');
    if (!source.includes('createWavRecordingEnvironment({ usbDiscovery, nativeRecording })')) throw Error('WAV editor discovery fixture no longer matches its production interface');
    testSoundEditor = source.replace('createWavRecordingEnvironment({ usbDiscovery, nativeRecording })', nativeEnrollmentFixture ? 'createWavRecordingEnvironment(globalThis.__nvTestNativeEnvironment())' : `createWavRecordingEnvironment({ usbDiscovery: ${nativeFixture || process.env.NV_WAV_USB_DISCOVERY_FIXTURE === '1' ? 'globalThis.__nvTestUsbDiscovery' : 'usbDiscovery'}, nativeRecording: ${nativeEditorFixture ? 'globalThis.__nvTestNativeFactory()' : 'nativeRecording'}, includeSimulations: ${includeSimulations} })`);
  }
  if (nativeFixture || nativeEditorFixture) {
    const { createNativeAcquisitionService } = await import('../ApplicationSystem/Instrumentation/native/NativeAcquisitionService.mjs');
    const { attachNativeAcquisitionChannel } = await import('../ApplicationSystem/Instrumentation/native/NativeAcquisitionChannel.mjs');
    const { createNativeAcquisitionClient } = await import('../ApplicationSystem/Instrumentation/native/NativeAcquisitionClient.mjs');
    createNativeClient = createNativeAcquisitionClient;
    const { createUsbTmcDiscoveryProvider } = await import('../ApplicationSystem/Instrumentation/native/UsbTmcDiscoveryProvider.mjs');
    const { createSimulatedTekRecordingProvider } = await import('../ApplicationSystem/public/DeviceManagement/SimulatedTekRecordingProvider.mjs');
    const { createSimulatedPortAudioRecordingProvider } = await import('../ApplicationSystem/public/DeviceManagement/SimulatedPortAudioRecordingProvider.mjs');
    if (nativeEditorFixture) { nativeMic = createSimulatedPortAudioRecordingProvider(); nativeTek = createSimulatedTekRecordingProvider(); }
    nativeUsb = createUsbTmcDiscoveryProvider({ discovery: { async refresh() { return [{ id: 'a'.repeat(48), vendor: '0699', product: '039b' }]; }, async resolve() { return {}; }, dispose() {} } });
    nativeService = createNativeAcquisitionService({ providers: [nativeUsb, ...(nativeEditorFixture ? [nativeMic, ...(nativeEnrollmentFixture ? [] : [nativeTek])] : [])], authenticate: peer => peer?.fixture === true ? {} : null, authorize: () => true, review: () => true, reviewEnrollment: () => true, ...(nativeReleaseFixture ? { releasePolicy: { review: () => true, authorizeNow: () => true } } : {}),
      enrollDevice: () => { const provider = createSimulatedTekRecordingProvider(); return { ready: Promise.resolve(provider), dispose() { provider.dispose(); } }; } });
    nativeServer = net.createServer(socket => { fixtureSockets.add(socket); socket.once('close', () => fixtureSockets.delete(socket)); attachNativeAcquisitionChannel(socket, nativeService, { fixture: true }).catch(() => socket.destroy()); });
    const socketPath = path.join(temp, 'native-fixture.sock'); await new Promise((resolve, reject) => nativeServer.once('error', reject).listen(socketPath, resolve));
    if (nativeEditorFixture) globalThis.__nvEditorSocketPath = socketPath;
    const socket = net.createConnection(socketPath); await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); }); nativeClient = createNativeAcquisitionClient(socket);
  }
  if (process.env.NV_WAV_REC7_DYNAMIC_TEST === '1') {
    const source = await fs.readFile(path.join(repo, 'ApplicationSystem/public/DeviceManagement/SimulatedRecordingSources.mjs'), 'utf8');
    const original = 'export const simulatedRecordingCatalog = Object.freeze({ list: () => simulatedRecordingSources, subscribe: () => () => {} });';
    if (!source.includes(original)) throw Error('Simulation catalog fixture no longer matches its production interface');
    const replacement = `let visible = simulatedRecordingSources; const listeners = new Set();
const emit = () => { for (const listener of listeners) listener(); };
globalThis.__nvRec7TestCatalog = Object.freeze({
  disconnect() { visible = simulatedRecordingSources.filter(source => source.id !== 'generator'); emit(); },
  disconnectScope() { visible = simulatedRecordingSources.filter(source => source.id !== 'scope'); emit(); },
  replace() { visible = simulatedRecordingSources.map(source => source.id === 'generator' ? { ...source, instanceId: 'replacement-instance' } : source); emit(); },
  restore() { visible = simulatedRecordingSources; emit(); }
});
export const simulatedRecordingCatalog = Object.freeze({ list: () => visible, subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); } });`;
    testCatalog = source.replace(original, replacement);
  }
  server = http.createServer((request, response) => { const pathname = request.url.split('?')[0];
    if (nativeEditorFixture && request.method === 'POST' && pathname.startsWith('/__nv-test-native/')) {
      let body = ''; request.on('data', chunk => { body += chunk; if (body.length > 8192) request.destroy(); }); request.on('end', async () => { try {
        const data = JSON.parse(body || '{}'), operation = pathname.slice('/__nv-test-native/'.length);
        if (operation === 'open') { const socket = net.createConnection(globalThis.__nvEditorSocketPath); await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('error', reject); }); const id = crypto.randomUUID(); editorClients.set(id, createNativeClient(socket)); response.writeHead(200, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(id)); return; }
        const client = editorClients.get(data.id); if (!client) throw Error('Unknown fixture client');
        const operations = { inventory: () => client.inventory(), discover: () => client.discover(), enroll: () => client.enroll(...data.args), unenroll: () => client.unenroll(), prepare: () => client.prepare(...data.args), start: () => client.start(), status: () => client.status(), samples: () => client.samples(), stop: () => client.stop(), cancel: () => client.cancel(), releaseResult: () => client.releaseResult(...data.args), releaseStatus: () => client.releaseStatus(), openResult: () => client.openResult(), readResult: () => client.readResult(...data.args), verifyResult: () => client.verifyResult(), disposeSession: () => client.disposeSession(), close: () => { editorClients.delete(data.id); client.close(); return null; } };
        if (!Object.hasOwn(operations, operation)) throw Error('Unknown fixture operation'); const result = await operations[operation](); response.writeHead(200, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(result));
      } catch (error) { console.error('Native test fixture:', error?.message || error); response.writeHead(400); response.end('Native test fixture error'); } });
    } else if (nativeFixture && request.method === 'POST' && ['/__nv-test-usb/discover', '/__nv-test-usb/enroll'].includes(pathname)) {
      let body = ''; request.on('data', chunk => { body += chunk; if (body.length > 8192) request.destroy(); }); request.on('end', async () => { try { const args = JSON.parse(body || '{}'); const result = pathname.endsWith('/discover') ? await nativeClient.discover() : await nativeClient.enroll(args.source, args.instanceId); response.writeHead(200, { 'Content-Type': 'application/json' }); response.end(JSON.stringify(result)); } catch { response.writeHead(400); response.end('Test fixture error'); } });
    } else if ((testCatalog && pathname === '/DeviceManagement/SimulatedRecordingSources.mjs') || (testSoundEditor && pathname === '/PanelInstances/EditorPanels/GraphicalEditors/SoundFamilyEditor.mjs')) { response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' }); response.end(pathname === '/DeviceManagement/SimulatedRecordingSources.mjs' ? testCatalog : testSoundEditor); } else app(request, response); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  browser = spawn('chromium', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1200,900', '--remote-debugging-port=0', `--user-data-dir=${path.join(temp, 'browser')}`, `http://127.0.0.1:${server.address().port}/`], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output = ''; const timer = setTimeout(() => reject(Error('Chromium endpoint timeout')), 20000); browser.stderr.on('data', data => { output += data; const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timer); resolve(match[1]); } }); browser.on('exit', () => reject(Error('Chromium exited'))); });
  const ws = new WebSocket(endpoint); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0; const pending = new Map();
  ws.onmessage = event => { const message = JSON.parse(event.data), entry = pending.get(message.id); if (!entry) return; pending.delete(message.id); message.error ? entry.reject(Error(message.error.message)) : entry.resolve(message.result); };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page');
  const { sessionId } = await call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` }, sessionId);
  for (let i = 0; i < 200; i++) { const result = await call('Runtime.evaluate', { expression: "location.origin !== 'null' && document.readyState === 'complete'", returnByValue: true }, sessionId); if (result.result?.value) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  const expression = await fs.readFile(new URL(nativeEnrollmentFixture ? './wav-native-enrollment-case.mjs' : './wav-rec7-workspace-case.mjs', import.meta.url), 'utf8');
  const microphoneFixture = process.env.NV_WAV_RELEASED_FIXTURE;
  const microphoneManifest = process.env.NV_WAV_RELEASED_MANIFEST;
  if (microphoneManifest && !microphoneFixture) throw Error('Microphone manifest requires the corresponding WAV fixture');
  await call('Runtime.evaluate', { expression: `window.__nvRec7MicFixture=${Boolean(microphoneFixture)};window.__nvRec7MicManifest=${Boolean(microphoneManifest)};window.__nvRec7MicPlayback=${process.env.NV_WAV_REC7_MIC_PLAYBACK === '1'};window.__nvRec7MicVisualCapture=${Boolean(process.env.NV_WAV_REC7_MIC_SCREENSHOT)};window.__nvRec7VisualCapture=${Boolean(process.env.NV_WAV_REC7_SCREENSHOT)};window.__nvRec7DynamicTest=${process.env.NV_WAV_REC7_DYNAMIC_TEST === '1'}` }, sessionId);
  await call('Runtime.evaluate', { expression: `window.__nvMockMediaDevices = [{kind:'audioinput',deviceId:'mock-input',groupId:'',label:'Built-in microphone (test fixture)'},{kind:'audiooutput',deviceId:'mock-output',groupId:'',label:'Test speaker'}]; navigator.mediaDevices.enumerateDevices = async () => window.__nvMockMediaDevices;` }, sessionId);
  await call('Runtime.evaluate', { expression: `window.__nvCatalogOnly=${process.env.NV_WAV_INPUT_CATALOG_ONLY === '1'}` }, sessionId);
  if (nativeEditorFixture) await call('Runtime.evaluate', { expression: `(async () => { const { createNativeRecordingCatalog } = await import('/DeviceManagement/NativeRecordingCatalog.mjs'); const { createNativeUsbRecordingDiscovery } = await import('/DeviceManagement/NativeUsbRecordingDiscovery.mjs'); const post = async (op, data) => { const response = await fetch('/__nv-test-native/' + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); if (!response.ok) throw Error('Native fixture request failed'); return response.json(); }; const makeClient = () => { const opened = post('open', {}); const request = (op, ...args) => opened.then(id => post(op, { id, args })); const client = {}; for (const name of ['inventory','discover','enroll','unenroll','prepare','start','status','samples','stop','cancel','releaseResult','releaseStatus','openResult','readResult','verifyResult','disposeSession']) client[name] = (...args) => request(name, ...args); client.close = () => { void request('close').catch(() => {}); }; return client; }; globalThis.__nvTestNativeFactory = () => createNativeRecordingCatalog({ client: makeClient(), releaseResults: ${nativeReleaseFixture} }); globalThis.__nvTestNativeEnvironment = () => { const client = makeClient(); return { nativeRecording: createNativeRecordingCatalog({ client, releaseResults: ${nativeReleaseFixture} }), usbDiscovery: createNativeUsbRecordingDiscovery({ client }) }; }; })()`, awaitPromise: true }, sessionId);
  if (nativeFixture) await call('Runtime.evaluate', { expression: `(async () => { const { createNativeUsbRecordingDiscovery } = await import('/DeviceManagement/NativeUsbRecordingDiscovery.mjs'); globalThis.__nvUsbEnrollCalls = 0; globalThis.__nvUsbFixtureId = 'usbtmc-' + 'a'.repeat(48); const post = async (op, data) => { const response = await fetch('/__nv-test-usb/' + op, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }); if (!response.ok) throw Error('Native fixture rejected request'); return response.json(); }; globalThis.__nvTestUsbDiscovery = createNativeUsbRecordingDiscovery({ client: { discover: () => post('discover', {}), enroll: (source, instanceId) => { globalThis.__nvUsbEnrollCalls++; return post('enroll', { source, instanceId }); } } }); globalThis.__nvUsbFixture = true; })()`, awaitPromise: true }, sessionId);
  else if (process.env.NV_WAV_USB_DISCOVERY_FIXTURE === '1') await call('Runtime.evaluate', { expression: `(() => { let entries = []; const listeners = new Set(); globalThis.__nvUsbEnrollCalls = 0; globalThis.__nvUsbFixtureId = 'fake-usbtmc'; globalThis.__nvTestUsbDiscovery = { catalog: { list: () => entries, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); } }, async refresh() { entries = [{ id: 'fake-usbtmc', instanceId: 'fake-usbtmc-instance', name: 'USB instrument (possible Tektronix DPO2004B)', origin: 'physical', availability: 'needs-enrollment', channels: [], diagnostic: 'Synthetic test observation; no device was accessed.' }]; for (const listener of listeners) listener(); return entries; }, async enroll(id, instance) { if (id !== 'fake-usbtmc' || instance !== 'fake-usbtmc-instance') throw Error('Unexpected test selection'); globalThis.__nvUsbEnrollCalls++; return 1; } }; globalThis.__nvUsbFixture = true; })()` }, sessionId);
  const evaluation = call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
  let completed; evaluation.then(result => { completed = result; if (result.exceptionDetails) console.error('Browser workflow failed:', result.exceptionDetails.exception?.description || result.exceptionDetails.text); });
  if (nativeEnrollmentFixture) {
    const result = await evaluation; if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    const inspection = spawnSync('python3', ['-c', 'import sys,wave,struct; w=wave.open(sys.argv[1],"rb"); assert (w.getnchannels(),w.getsampwidth(),w.getframerate(),w.getnframes())==(1,2,250000000,100000); a=struct.unpack("<100000h",w.readframes(100000)); assert a[0]==0 and a[62]==16384 and a[125]==0; print("independent enrolled Tek WAV: 100000 frames at 250 MHz")', path.join(temp, 'Notebook', 'native-enrolled.wav')], { encoding: 'utf8' });
    if (inspection.status !== 0) throw Error(`Independent enrolled WAV inspection failed: ${inspection.stderr}`);
    console.log('NV_WAV_NATIVE_ENROLLMENT ' + JSON.stringify(result.result.value)); console.log(inspection.stdout.trim()); ws.close();
  } else if (process.env.NV_WAV_INPUT_CATALOG_ONLY === '1') {
    const result = await evaluation; if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    console.log('NV_WAV_INPUT_CATALOG ' + JSON.stringify(result.result.value)); ws.close();
  } else {
  if (process.env.NV_WAV_REC7_SCREENSHOT) {
    let ready = false; for (let i = 0; i < 400 && !ready && !completed; i++) { const state = await call('Runtime.evaluate', { expression: 'Boolean(window.__nvRec7VisualReady)', returnByValue: true }, sessionId); ready = Boolean(state.result?.value); if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
    if (!ready) throw Error(completed?.exceptionDetails?.exception?.description || 'Recording toolbar screenshot fixture did not become ready');
    const screenshot = await call('Page.captureScreenshot', {}, sessionId); await fs.writeFile(process.env.NV_WAV_REC7_SCREENSHOT, Buffer.from(screenshot.data, 'base64'));
    await call('Runtime.evaluate', { expression: 'window.__nvRec7VisualResume()' }, sessionId);
  }
  let exportReady = false; for (let i = 0; i < 800 && !exportReady && !completed; i++) { const state = await call('Runtime.evaluate', { expression: 'Boolean(window.__nvScopeExportReady)', returnByValue: true }, sessionId); exportReady = Boolean(state.result?.value); if (!exportReady) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!exportReady) throw Error(completed?.exceptionDetails?.exception?.description || 'Scope manifest export fixture did not become ready');
  const point = (await call('Runtime.evaluate', { expression: `(() => { const e = document.querySelector('#sub-toolbar [data-wav-action="import-manifest-export"]'); e.scrollIntoView({block:'center'}); const r = e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`, returnByValue: true }, sessionId)).result.value;
  await call('Input.dispatchMouseEvent', { type:'mousePressed', button:'left', clickCount:1, ...point }, sessionId); await call('Input.dispatchMouseEvent', { type:'mouseReleased', button:'left', clickCount:1, ...point }, sessionId);
  let attachReady = false; for (let i = 0; i < 800 && !attachReady && !completed; i++) { const state = await call('Runtime.evaluate', { expression: 'Boolean(window.__nvScopeAttachReady)', returnByValue: true }, sessionId); attachReady = Boolean(state.result?.value); if (!attachReady) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!attachReady) throw Error(completed?.exceptionDetails?.exception?.description || 'Scope reattachment fixture did not become ready');
  const manifestText = (await call('Runtime.evaluate', { expression: 'window.__nvScopeManifestBlob.text()', awaitPromise: true, returnByValue: true }, sessionId)).result.value;
  const manifestPath = path.join(temp, 'scope-manifest.json'); await fs.writeFile(manifestPath, manifestText);
  const root = await call('DOM.getDocument', {}, sessionId), attach = await call('DOM.querySelector', { nodeId: root.root.nodeId, selector: '#sub-toolbar [data-wav-action="import-manifest-attach"]' }, sessionId);
  await call('DOM.setFileInputFiles', { nodeId: attach.nodeId, files: [manifestPath] }, sessionId);
  if (microphoneFixture) {
    let ready = false; for (let i = 0; i < 800 && !ready && !completed; i++) { const state = await call('Runtime.evaluate', { expression: 'Boolean(window.__nvRec7MicReady)', returnByValue: true }, sessionId); ready = Boolean(state.result?.value); if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
    if (!ready) throw Error(completed?.exceptionDetails?.exception?.description || 'Microphone handoff fixture did not become ready');
    const micRoot = await call('DOM.getDocument', {}, sessionId), input = await call('DOM.querySelector', { nodeId: micRoot.root.nodeId, selector: '#sub-toolbar [data-wav-action="import"]' }, sessionId);
    const micManifestInput = microphoneManifest && await call('DOM.querySelector', { nodeId: micRoot.root.nodeId, selector: '#sub-toolbar [data-wav-action="import-manifest-file"]' }, sessionId);
    if (microphoneManifest) await call('DOM.setFileInputFiles', { nodeId: micManifestInput.nodeId, files: [microphoneManifest] }, sessionId);
    await call('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [microphoneFixture] }, sessionId);
    if (process.env.NV_WAV_REC7_MIC_SCREENSHOT) {
      let visual = false; for (let i = 0; i < 800 && !visual && !completed; i++) { const state = await call('Runtime.evaluate', { expression: 'Boolean(window.__nvRec7MicVisualReady)', returnByValue: true }, sessionId); visual = Boolean(state.result?.value); if (!visual) await new Promise(resolve => setTimeout(resolve, 50)); }
      if (!visual) throw Error(completed?.exceptionDetails?.exception?.description || 'Microphone waveform screenshot fixture did not become ready');
      const screenshot = await call('Page.captureScreenshot', {}, sessionId); await fs.writeFile(process.env.NV_WAV_REC7_MIC_SCREENSHOT, Buffer.from(screenshot.data, 'base64'));
      await call('Runtime.evaluate', { expression: 'window.__nvRec7MicVisualResume()' }, sessionId);
    }
    if (process.env.NV_WAV_REC7_MIC_PLAYBACK === '1') {
      let ready = false; for (let i = 0; i < 800 && !ready && !completed; i++) { const state = await call('Runtime.evaluate', { expression: 'Boolean(window.__nvMicPlaybackReady)', returnByValue: true }, sessionId); ready = Boolean(state.result?.value); if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
      if (!ready) throw Error(completed?.exceptionDetails?.exception?.description || 'Microphone browser playback fixture did not become ready');
      const playback = await call('Runtime.evaluate', { expression: `document.querySelector('[data-nv-wav-editor] audio').play()`, awaitPromise: true, userGesture: true }, sessionId);
      if (playback.exceptionDetails) throw Error(playback.exceptionDetails.exception?.description || 'Browser audio playback failed');
    }
    let failureReady = false; for (let i = 0; i < 800 && !failureReady && !completed; i++) { const state = await call('Runtime.evaluate', { expression: 'Boolean(window.__nvRec7MicFailureReady)', returnByValue: true }, sessionId); failureReady = Boolean(state.result?.value); if (!failureReady) await new Promise(resolve => setTimeout(resolve, 50)); }
    if (!failureReady) throw Error(completed?.exceptionDetails?.exception?.description || 'Microphone preview-failure fixture did not become ready');
    if (microphoneManifest) await call('DOM.setFileInputFiles', { nodeId: micManifestInput.nodeId, files: [microphoneManifest] }, sessionId);
    await call('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [microphoneFixture] }, sessionId);
    if (microphoneManifest) {
      let ready = false; for (let i = 0; i < 800 && !ready && !completed; i++) { const state = await call('Runtime.evaluate', { expression: 'Boolean(window.__nvMicExportReady)', returnByValue: true }, sessionId); ready = Boolean(state.result?.value); if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
      if (!ready) throw Error(completed?.exceptionDetails?.exception?.description || 'Microphone manifest export fixture did not become ready');
      const position = (await call('Runtime.evaluate', { expression: `(() => { const e = document.querySelector('#sub-toolbar [data-wav-action="import-manifest-export"]'); e.scrollIntoView({block:'center'}); const r = e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`, returnByValue: true }, sessionId)).result.value;
      await call('Input.dispatchMouseEvent', { type:'mousePressed', button:'left', clickCount:1, ...position }, sessionId); await call('Input.dispatchMouseEvent', { type:'mouseReleased', button:'left', clickCount:1, ...position }, sessionId);
      let attachMic = false; for (let i = 0; i < 800 && !attachMic && !completed; i++) { const state = await call('Runtime.evaluate', { expression: 'Boolean(window.__nvMicAttachReady)', returnByValue: true }, sessionId); attachMic = Boolean(state.result?.value); if (!attachMic) await new Promise(resolve => setTimeout(resolve, 50)); }
      if (!attachMic) throw Error(completed?.exceptionDetails?.exception?.description || 'Microphone manifest reattachment fixture did not become ready');
      const exported = (await call('Runtime.evaluate', { expression: 'window.__nvMicManifestBlob.text()', awaitPromise: true, returnByValue: true }, sessionId)).result.value;
      const manifest = path.join(temp, 'mic-manifest.json'); await fs.writeFile(manifest, exported);
      const currentRoot = await call('DOM.getDocument', {}, sessionId), attachMicInput = await call('DOM.querySelector', { nodeId: currentRoot.root.nodeId, selector: '#sub-toolbar [data-wav-action="import-manifest-attach"]' }, sessionId);
      await call('DOM.setFileInputFiles', { nodeId: attachMicInput.nodeId, files: [manifest] }, sessionId);
    }
  }
  let dmsReady = false; for (let i = 0; i < 800 && !dmsReady && !completed; i++) { const state = await call('Runtime.evaluate', { expression: 'Boolean(window.__nvDmsTekExportReady)', returnByValue: true }, sessionId); dmsReady = Boolean(state.result?.value); if (!dmsReady) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!dmsReady) throw Error(completed?.exceptionDetails?.exception?.description || 'DMS scope manifest export fixture did not become ready');
  const dmsPoint = (await call('Runtime.evaluate', { expression: `(() => { const e = document.querySelector('#sub-toolbar [data-wav-action="import-manifest-export"]'); e.scrollIntoView({block:'center'}); const r = e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`, returnByValue: true }, sessionId)).result.value;
  await call('Input.dispatchMouseEvent', { type:'mousePressed', button:'left', clickCount:1, ...dmsPoint }, sessionId); await call('Input.dispatchMouseEvent', { type:'mouseReleased', button:'left', clickCount:1, ...dmsPoint }, sessionId);
  let dmsAttachReady = false; for (let i = 0; i < 800 && !dmsAttachReady && !completed; i++) { const state = await call('Runtime.evaluate', { expression: 'Boolean(window.__nvDmsTekAttachReady)', returnByValue: true }, sessionId); dmsAttachReady = Boolean(state.result?.value); if (!dmsAttachReady) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!dmsAttachReady) throw Error(completed?.exceptionDetails?.exception?.description || 'DMS scope manifest attachment did not become ready');
  const dmsManifest = (await call('Runtime.evaluate', { expression: 'window.__nvDmsTekManifestBlob.text()', awaitPromise: true, returnByValue: true }, sessionId)).result.value;
  const dmsManifestPath = path.join(temp, 'dms-scope-manifest.json'); await fs.writeFile(dmsManifestPath, dmsManifest);
  const dmsRoot = await call('DOM.getDocument', {}, sessionId), dmsAttach = await call('DOM.querySelector', { nodeId: dmsRoot.root.nodeId, selector: '#sub-toolbar [data-wav-action="import-manifest-attach"]' }, sessionId);
  await call('DOM.setFileInputFiles', { nodeId: dmsAttach.nodeId, files: [dmsManifestPath] }, sessionId);
  let micDmsReady = false; for (let i = 0; i < 800 && !micDmsReady && !completed; i++) { const state = await call('Runtime.evaluate', { expression: 'Boolean(window.__nvDmsMicExportReady)', returnByValue: true }, sessionId); micDmsReady = Boolean(state.result?.value); if (!micDmsReady) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!micDmsReady) throw Error(completed?.exceptionDetails?.exception?.description || 'DMS microphone manifest export did not become ready');
  const micDmsPoint = (await call('Runtime.evaluate', { expression: `(() => { const e = document.querySelector('#sub-toolbar [data-wav-action="import-manifest-export"]'); e.scrollIntoView({block:'center'}); const r = e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`, returnByValue: true }, sessionId)).result.value;
  await call('Input.dispatchMouseEvent', { type:'mousePressed', button:'left', clickCount:1, ...micDmsPoint }, sessionId); await call('Input.dispatchMouseEvent', { type:'mouseReleased', button:'left', clickCount:1, ...micDmsPoint }, sessionId);
  let micDmsAttachReady = false; for (let i = 0; i < 800 && !micDmsAttachReady && !completed; i++) { const state = await call('Runtime.evaluate', { expression: 'Boolean(window.__nvDmsMicAttachReady)', returnByValue: true }, sessionId); micDmsAttachReady = Boolean(state.result?.value); if (!micDmsAttachReady) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!micDmsAttachReady) throw Error(completed?.exceptionDetails?.exception?.description || 'DMS microphone manifest attachment did not become ready');
  const micDmsManifest = (await call('Runtime.evaluate', { expression: 'window.__nvDmsMicManifestBlob.text()', awaitPromise: true, returnByValue: true }, sessionId)).result.value;
  const micDmsManifestPath = path.join(temp, 'dms-microphone-manifest.json'); await fs.writeFile(micDmsManifestPath, micDmsManifest);
  const micDmsRoot = await call('DOM.getDocument', {}, sessionId), micDmsAttach = await call('DOM.querySelector', { nodeId: micDmsRoot.root.nodeId, selector: '#sub-toolbar [data-wav-action="import-manifest-attach"]' }, sessionId);
  await call('DOM.setFileInputFiles', { nodeId: micDmsAttach.nodeId, files: [micDmsManifestPath] }, sessionId);
  for (const model of ['DHO804', 'DHO814']) {
    let ready = false; for (let i = 0; i < 800 && !ready && !completed; i++) { const state = await call('Runtime.evaluate', { expression: `window.__nvRigolStage === '${model}:export'`, returnByValue: true }, sessionId); ready = Boolean(state.result?.value); if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
    if (!ready) throw Error(completed?.exceptionDetails?.exception?.description || `${model} manifest export did not become ready`);
    const point = (await call('Runtime.evaluate', { expression: `(() => { const e = document.querySelector('#sub-toolbar [data-wav-action="import-manifest-export"]'); e.scrollIntoView({block:'center'}); const r = e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`, returnByValue: true }, sessionId)).result.value;
    await call('Input.dispatchMouseEvent', { type:'mousePressed', button:'left', clickCount:1, ...point }, sessionId); await call('Input.dispatchMouseEvent', { type:'mouseReleased', button:'left', clickCount:1, ...point }, sessionId);
    ready = false; for (let i = 0; i < 800 && !ready && !completed; i++) { const state = await call('Runtime.evaluate', { expression: `window.__nvRigolStage === '${model}:attach'`, returnByValue: true }, sessionId); ready = Boolean(state.result?.value); if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
    if (!ready) throw Error(completed?.exceptionDetails?.exception?.description || `${model} manifest attachment did not become ready`);
    const manifest = (await call('Runtime.evaluate', { expression: 'window.__nvRigolManifestBlob.text()', awaitPromise: true, returnByValue: true }, sessionId)).result.value;
    const manifestPath = path.join(temp, `${model}-manifest.json`); await fs.writeFile(manifestPath, manifest);
    const root = await call('DOM.getDocument', {}, sessionId), attach = await call('DOM.querySelector', { nodeId: root.root.nodeId, selector: '#sub-toolbar [data-wav-action="import-manifest-attach"]' }, sessionId);
    await call('DOM.setFileInputFiles', { nodeId: attach.nodeId, files: [manifestPath] }, sessionId);
  }
  const result = await Promise.race([evaluation, new Promise((_, reject) => { const timer = setTimeout(() => reject(Error('WAV workspace check timed out')), 90000); timer.unref(); })]);
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  const validation = spawnSync('python3', ['-c', 'import sys,wave,struct; w=wave.open(sys.argv[1],"rb"); assert (w.getnchannels(),w.getsampwidth(),w.getframerate())==(1,2,8000); n=w.getnframes(); raw=w.readframes(n); assert n>0 and any(struct.unpack("<%dh"%n,raw)); print("independent WAV:",n,"frames",n/8000,"seconds")', path.join(temp, 'Notebook', 'rec7-disposable.wav')], { encoding: 'utf8' });
  if (validation.status !== 0) throw Error(`Independent WAV inspection failed: ${validation.stderr}`);
  const scopeValidation = spawnSync('python3', ['-c', 'import sys,wave,struct; w=wave.open(sys.argv[1],"rb"); assert (w.getnchannels(),w.getsampwidth(),w.getframerate(),w.getnframes())==(2,2,16000,160); v=struct.unpack("<320h",w.readframes(160)); assert max(v[::2])>10000 and max(v[1::2])>10000 and v[0]!=v[1]; print("independent scope WAV: 160 stereo frames, 16000 Hz")', path.join(temp, 'Notebook', 'rec7-scope.wav')], { encoding: 'utf8' });
  if (scopeValidation.status !== 0) throw Error(`Independent scope WAV inspection failed: ${scopeValidation.stderr}`);
  const dmsValidation = spawnSync('python3', ['-c', 'import sys,wave,struct\ns=wave.open(sys.argv[1],"rb"); assert (s.getnchannels(),s.getsampwidth(),s.getframerate(),s.getnframes())==(1,2,250000000,100000); a=struct.unpack("<100000h",s.readframes(100000)); assert a[0]==0 and a[62]==16384 and a[125]==0\nm=wave.open(sys.argv[2],"rb"); assert (m.getnchannels(),m.getsampwidth(),m.getframerate(),m.getnframes())==(2,2,48000,240000); b=struct.unpack("<480000h",m.readframes(240000)); assert b[0]==0 and b[1]==8192 and b[240]==8192 and b[241]==0; assert b[0::2]!=b[1::2]\nfor p in sys.argv[3:]:\n w=wave.open(p,"rb"); assert (w.getnchannels(),w.getsampwidth(),w.getframerate(),w.getnframes())==(1,2,8000,128); q=struct.unpack("<128h",w.readframes(128)); assert q[0]==0 and q[20]==16384\nprint("independent DMS WAV: 250 MHz scope, five-second stereo microphone, Rigol, and generator samples verified")', path.join(temp, 'Notebook', 'rec7-dms-tek.wav'), path.join(temp, 'Notebook', 'rec7-dms-microphone.wav'), path.join(temp, 'Notebook', 'rec7-dho804.wav'), path.join(temp, 'Notebook', 'rec7-dho814.wav'), path.join(temp, 'Notebook', 'rec7-dms-generator.wav')], { encoding: 'utf8' });
  if (dmsValidation.status !== 0) throw Error(`Independent DMS WAV inspection failed: ${dmsValidation.stderr}`);
  if (microphoneFixture) {
    const microphoneValidation = spawnSync('python3', ['-c', 'import sys,wave,struct; w=wave.open(sys.argv[1],"rb"); assert (w.getnchannels(),w.getsampwidth(),w.getframerate())==(2,2,48000); n=w.getnframes(); v=struct.unpack("<%dh"%(n*2),w.readframes(n)); assert n>0 and any(v); print("independent microphone WAV:",n,"stereo frames")', path.join(temp, 'Notebook', 'rec7-mic.wav')], { encoding: 'utf8' });
    if (microphoneValidation.status !== 0) throw Error(`Independent microphone WAV inspection failed: ${microphoneValidation.stderr}`); console.log(microphoneValidation.stdout.trim());
  }
  console.log('NV_WAV_REC7_WORKSPACE ' + JSON.stringify(result.result.value)); console.log(validation.stdout.trim()); console.log(scopeValidation.stdout.trim()); console.log(dmsValidation.stdout.trim()); ws.close();
  }
} finally {
  browser?.kill(); server?.closeAllConnections();
  if (server?.listening) await Promise.race([new Promise(resolve => server.close(resolve)), new Promise(resolve => setTimeout(resolve, 2000))]);
  nativeClient?.close(); for (const client of editorClients.values()) client.close(); editorClients.clear(); for (const socket of fixtureSockets) socket.destroy(); await nativeService?.shutdown(); if (nativeServer?.listening) await new Promise(resolve => nativeServer.close(resolve)); nativeUsb?.dispose(); nativeMic?.dispose(); nativeTek?.dispose();
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

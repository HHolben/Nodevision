// Nodevision/scripts/test-wav-rec7-workspace.mjs
// This script tests simulated WAV editing against a disposable authenticated Nodevision server and Notebook.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createCarolFixture } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCarolFixture.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = await fs.mkdtemp('/tmp/nv-wav-rec7-'); process.env.NODEVISION_ROOT = temp;
let server, browser;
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
  let testCatalog;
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
  server = http.createServer((request, response) => { if (testCatalog && request.url.split('?')[0] === '/DeviceManagement/SimulatedRecordingSources.mjs') { response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' }); response.end(testCatalog); } else app(request, response); });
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
  const expression = await fs.readFile(new URL('./wav-rec7-workspace-case.mjs', import.meta.url), 'utf8');
  const microphoneFixture = process.env.NV_WAV_RELEASED_FIXTURE;
  const microphoneManifest = process.env.NV_WAV_RELEASED_MANIFEST;
  if (microphoneManifest && !microphoneFixture) throw Error('Microphone manifest requires the corresponding WAV fixture');
  await call('Runtime.evaluate', { expression: `window.__nvRec7MicFixture=${Boolean(microphoneFixture)};window.__nvRec7MicManifest=${Boolean(microphoneManifest)};window.__nvRec7MicPlayback=${process.env.NV_WAV_REC7_MIC_PLAYBACK === '1'};window.__nvRec7MicVisualCapture=${Boolean(process.env.NV_WAV_REC7_MIC_SCREENSHOT)};window.__nvRec7VisualCapture=${Boolean(process.env.NV_WAV_REC7_SCREENSHOT)};window.__nvRec7DynamicTest=${process.env.NV_WAV_REC7_DYNAMIC_TEST === '1'}` }, sessionId);
  const evaluation = call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
  let completed; evaluation.then(result => { completed = result; });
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
  const result = await Promise.race([evaluation, new Promise((_, reject) => { const timer = setTimeout(() => reject(Error('WAV workspace check timed out')), 90000); timer.unref(); })]);
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  const validation = spawnSync('python3', ['-c', 'import sys,wave,struct; w=wave.open(sys.argv[1],"rb"); assert (w.getnchannels(),w.getsampwidth(),w.getframerate())==(1,2,8000); n=w.getnframes(); raw=w.readframes(n); assert n>0 and any(struct.unpack("<%dh"%n,raw)); print("independent WAV:",n,"frames",n/8000,"seconds")', path.join(temp, 'Notebook', 'rec7-disposable.wav')], { encoding: 'utf8' });
  if (validation.status !== 0) throw Error(`Independent WAV inspection failed: ${validation.stderr}`);
  const scopeValidation = spawnSync('python3', ['-c', 'import sys,wave,struct; w=wave.open(sys.argv[1],"rb"); assert (w.getnchannels(),w.getsampwidth(),w.getframerate(),w.getnframes())==(2,2,16000,160); v=struct.unpack("<320h",w.readframes(160)); assert max(v[::2])>10000 and max(v[1::2])>10000 and v[0]!=v[1]; print("independent scope WAV: 160 stereo frames, 16000 Hz")', path.join(temp, 'Notebook', 'rec7-scope.wav')], { encoding: 'utf8' });
  if (scopeValidation.status !== 0) throw Error(`Independent scope WAV inspection failed: ${scopeValidation.stderr}`);
  if (microphoneFixture) {
    const microphoneValidation = spawnSync('python3', ['-c', 'import sys,wave,struct; w=wave.open(sys.argv[1],"rb"); assert (w.getnchannels(),w.getsampwidth(),w.getframerate())==(2,2,48000); n=w.getnframes(); v=struct.unpack("<%dh"%(n*2),w.readframes(n)); assert n>0 and any(v); print("independent microphone WAV:",n,"stereo frames")', path.join(temp, 'Notebook', 'rec7-mic.wav')], { encoding: 'utf8' });
    if (microphoneValidation.status !== 0) throw Error(`Independent microphone WAV inspection failed: ${microphoneValidation.stderr}`); console.log(microphoneValidation.stdout.trim());
  }
  console.log('NV_WAV_REC7_WORKSPACE ' + JSON.stringify(result.result.value)); console.log(validation.stdout.trim()); console.log(scopeValidation.stdout.trim()); ws.close();
} finally {
  browser?.kill(); server?.closeAllConnections();
  if (server?.listening) await Promise.race([new Promise(resolve => server.close(resolve)), new Promise(resolve => setTimeout(resolve, 2000))]);
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

// Nodevision/scripts/test-inst-021-p1-browser.mjs
// This script exercises the production handoff routes and WAV editor with synthetic host fixtures.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Duplex, PassThrough } from 'node:stream';
import express from 'express';
import cookieParser from 'cookie-parser';
import { createHandoffQueue } from '../ApplicationSystem/Instrumentation/handoff/HandoffQueue.mjs';
import { registerWorkspaceHandoffRoutes } from '../ApplicationSystem/Instrumentation/handoff/WorkspaceHandoff.mjs';
import { startProtectedHandoffCompanion } from '../ApplicationSystem/Instrumentation/handoff/ProtectedHandoffCompanion.mjs';
import { createLinuxProtectedNativeHost } from '../ApplicationSystem/Instrumentation/native/LinuxProtectedNativeHost.mjs';
import { createNativePortAudioDiscovery } from '../ApplicationSystem/Instrumentation/native/NativePortAudioDiscovery.mjs';
import { createNativeAcquisitionClient } from '../ApplicationSystem/Instrumentation/native/NativeAcquisitionClient.mjs';
import { spawnSimulatedPortAudio } from '../ApplicationSystem/public/DeviceManagement/SimulatedPortAudioWorker.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), temp = await fs.mkdtemp('/tmp/nv-p1-browser-'); process.env.NODEVISION_ROOT = temp;
const streams = () => { const a = new PassThrough(), b = new PassThrough(); return { client: Duplex.from({ readable: b, writable: a }), server: Duplex.from({ readable: a, writable: b }) }; };
let host, companion, server, browser, ws;
try {
  await fs.mkdir(path.join(temp, 'Notebook'), { recursive: true });
  const gate = { ordinaryUid: process.getuid() + 1, environment: {}, async assertCurrent() {} }, peer = {}, principal = {}, decisions = [], queue = createHandoffQueue(), owner = {};
  const input = { index: 3, name: 'Synthetic input', host_api: 'Fixture', max_input_channels: 2, max_output_channels: 0, default_sample_rate: 8000 };
  const provider = createNativePortAudioDiscovery({ enumerate: async () => ({ backend: 'PortAudio / python-sounddevice', devices: [input] }), spawnProcess: spawnSimulatedPortAudio, workerPath: '/fixture/worker.py' });
  host = await createLinuxProtectedNativeHost({ gate, provider, authenticatePeer: value => value === peer ? principal : null, authorizePeer: () => true, authorizeReleaseNow: () => true,
    reviewFactory: async () => ({ enrollment: async () => { decisions.push('enrollment'); return true; }, acquisition: async () => { decisions.push('acquisition'); return true; }, release: async () => { decisions.push('release'); return true; }, dispose() {} }) });
  const connect = async () => { queue.connect(owner); return { request: async (operation, args = {}) => ({ poll: () => queue.poll(owner), check: () => queue.check(owner, args.id), progress: () => queue.progress(owner, args.id, args.state), fail: () => queue.fail(owner, args.id), begin: () => queue.begin(owner, args.id, args.header), chunk: () => queue.chunk(owner, args.id, args.offset, args.channels), finish: () => queue.finish(owner, args.id, args.sha256) })[operation](), close: () => queue.disconnect(owner) }; };
  companion = await startProtectedHandoffCompanion({ gate, connect, makeReview: async () => ({ proposal: async () => { decisions.push('proposal'); return true; }, selectInput: async () => true, dispose() {} }), makeNative: () => ({ async connect() { const pair = streams(); await host.attach(pair.server, peer); return createNativeAcquisitionClient(pair.client); }, close() {} }) });
  const { default: createApp } = await import('../ApplicationSystem/server.mjs'), AuthService = await import('../ApplicationSystem/Auth/AuthService.mjs'), { identityMiddleware } = await import('../ApplicationSystem/server/middleware/authIdentity.mjs');
  const app = await createApp({ runtimeRoot: temp, applicationSystemRoot: path.join(repo, 'ApplicationSystem'), nodeModulesDir: path.join(repo, 'ApplicationSystem/node_modules'), host: '127.0.0.1', port: 0 });
  // The route implementation is production code; the queue, peer and approvals
  // are injected synthetic fixtures, not an operating-system qualification.
  const frontend = express(); frontend.use(express.json({ limit: '16kb' })); frontend.use(cookieParser()); frontend.use(identityMiddleware(AuthService)); registerWorkspaceHandoffRoutes(frontend, { queue }); frontend.use(app);
  server = http.createServer(frontend); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  browser = spawn('chromium', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1200,900', '--remote-debugging-port=0', `--user-data-dir=${path.join(temp, 'browser')}`, `http://127.0.0.1:${server.address().port}/`], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output = ''; const timer = setTimeout(() => reject(Error('Chromium startup timed out.')), 20000); browser.stderr.on('data', data => { output += data; const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timer); resolve(match[1]); } }); browser.on('exit', () => reject(Error('Chromium exited.'))); });
  ws = new WebSocket(endpoint); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0; const pending = new Map(); ws.onmessage = event => { const message = JSON.parse(event.data), item = pending.get(message.id); if (!item) return; pending.delete(message.id); message.error ? item.reject(Error(message.error.message)) : item.resolve(message.result); };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page'), { sessionId } = await call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` }, sessionId);
  for (let i = 0; i < 200; i++) { if ((await call('Runtime.evaluate', { expression: "document.readyState === 'complete' && location.origin !== 'null'", returnByValue: true }, sessionId)).result?.value) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  await call('Runtime.evaluate', { expression: "navigator.mediaDevices.enumerateDevices = async () => []; navigator.mediaDevices.getUserMedia = () => { throw Error('Physical media access is forbidden in this test.'); };" }, sessionId);
  const expression = await fs.readFile(new URL('./inst-021-p1-browser-case.mjs', import.meta.url), 'utf8'), result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  if (decisions.join(',') !== 'proposal,enrollment,acquisition,release') throw Error(`Unexpected protected review sequence: ${decisions.join(',')}`);
  const inspection = spawnSync('python3', ['-c', 'import sys,wave; w=wave.open(sys.argv[1],"rb"); assert (w.getnchannels(),w.getsampwidth(),w.getframerate(),w.getnframes())==(1,2,8000,128); print("independent WAV: 128 PCM16 frames, 8000 Hz")', path.join(temp, 'Notebook', 'p1-handoff.wav')], { encoding: 'utf8' });
  if (inspection.status !== 0) throw Error(inspection.stderr); console.log('INST-021-P1 browser:', JSON.stringify(result.result.value)); console.log(inspection.stdout.trim());
} finally {
  ws?.close(); browser?.kill('SIGTERM'); if (browser) await new Promise(resolve => { if (browser.exitCode !== null) return resolve(); browser.once('exit', resolve); setTimeout(resolve, 2000).unref(); });
  if (server) await new Promise(resolve => server.close(resolve)); await companion?.close(); await host?.close(); await fs.rm(temp, { recursive: true, force: true });
}

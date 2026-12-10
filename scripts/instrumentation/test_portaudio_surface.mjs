// Protected UI integration with a hardware-free provider injected into a disposable source build.
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { startProtectedInstrumentationServer } from '../../ApplicationSystem/Instrumentation/ProtectedInstrumentationServer.mjs';

const root = await mkdtemp('/tmp/nv-portaudio-ui-'); let server, browser, socket;
try {
  await mkdir(join(root, 'recordings'), { mode: 0o700 });
  server = await startProtectedInstrumentationServer({ testOnlyPortAudioFixture: true, recordingDirectory: join(root, 'recordings') });
  browser = spawn('chromium', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--remote-debugging-port=0', `--user-data-dir=${join(root, 'profile')}`, '--window-size=1200,1200', server.launchUrl], { stdio: ['ignore', 'ignore', 'pipe'] });
  let debug = '';
  browser.stderr.setEncoding('utf8'); browser.stderr.on('data', chunk => { debug += chunk; });
  let address; for (let i = 0; i < 200 && !address; i++) { address = debug.match(/DevTools listening on (ws:\/\/[^\s]+)/)?.[1]; if (!address) await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!address) throw Error('Chromium debugging endpoint unavailable');
  socket = new WebSocket(address); await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let next = 0; const pending = new Map();
  socket.onmessage = event => { const value = JSON.parse(event.data), entry = pending.get(value.id); if (!entry) return; pending.delete(value.id); value.error ? entry.reject(Error(value.error.message)) : entry.resolve(value.result); };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++next; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const page = (await call('Target.getTargets')).targetInfos.find(info => info.type === 'page');
  const { sessionId } = await call('Target.attachToTarget', { targetId: page.targetId, flatten: true });
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId); if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result.value; };
  const wait = async (expression, label) => { for (let i = 0; i < 300; i++) { if (await evaluate(expression).catch(() => false)) return; await new Promise(resolve => setTimeout(resolve, 50)); } throw Error(`${label}: ${await evaluate("document.getElementById('status')?.textContent").catch(() => '')}`); };
  const click = async id => { await evaluate(`document.getElementById('${id}').scrollIntoView({block:'center'})`); const p = await evaluate(`(()=>{const r=document.getElementById('${id}').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`); await call('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...p }, sessionId); await call('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...p }, sessionId); };
  const check = async (expression, label) => { if (!await evaluate(expression)) throw Error(label); console.log(`PASS ${label}`); };
  await wait("document.readyState === 'complete' && !!window.__nvTestPortAudio", 'Protected UI unavailable');
  await evaluate('window.confirm=()=>true'); await click('discover');
  await wait("[...document.querySelectorAll('#device-select option')].some(x=>x.value.startsWith('portaudio:'))", 'Injected input not listed');
  await check("document.querySelector('#device-select option[value^=portaudio]').textContent.includes('simulated test input')", 'injected source is visibly simulated');
  await evaluate("document.getElementById('new-channels').value='2';document.getElementById('new-rate').value='8000'"); await click('new');
  await evaluate("document.getElementById('device-select').value=[...document.querySelectorAll('#device-select option')].find(x=>x.value.startsWith('portaudio:')).value;document.getElementById('mic-channels').value='2';document.getElementById('mic-rate').value='8000';document.getElementById('mic-duration').value='0.2'");
  await click('record'); await wait("document.getElementById('review').open", 'Review did not open');
  await check("document.getElementById('review-details').textContent.includes('simulated test input')", 'one-use review identifies the simulated input');
  await evaluate("document.getElementById('approve').click()"); await check("document.getElementById('review').open", 'synthetic approval cannot start the acquisition');
  await click('approve'); await wait("document.getElementById('status').textContent.startsWith('review:')", 'Injected recording did not stage');
  await wait("document.getElementById('live-waveform-info').textContent.includes('channel 2 peak')", 'Two-channel live preview unavailable');
  await click('apply'); await check("document.getElementById('document-info').textContent.includes('2 channel(s), 8000 Hz, 1600 frames')", 'Apply commits injected stereo samples');
  await click('undo'); await check("document.getElementById('document-info').textContent.includes('0 frames')", 'undo removes the recording');
  await click('redo'); await check("document.getElementById('document-info').textContent.includes('1600 frames')", 'redo restores the recording');
  await click('private-save'); await wait("document.getElementById('status').textContent === 'Private recording saved.'", 'Private save failed');
  await click('new'); await click('private-open'); await wait("document.getElementById('status').textContent === 'Opened a private recording.'", 'Private reopen failed');
  await check("document.getElementById('document-info').textContent.includes('1600 frames')", 'saved injected recording reopens with its frames');
  await click('record'); await wait("document.getElementById('review').open", 'Second review did not open'); await click('approve');
  await wait("document.getElementById('status').textContent.startsWith('review:')", 'Second recording did not stage');
  await evaluate('window.__nvTestPortAudio.disconnect()');
  await wait("document.getElementById('status').textContent.includes('pending samples were discarded')", 'Source invalidation did not discard staged samples');
  await check("document.querySelector('#device-select option[value^=portaudio]')?.disabled && document.querySelector('#device-select option[value^=portaudio]').textContent.includes('unavailable')", 'disconnected input is visibly unavailable');
  await click('apply'); await check("document.getElementById('document-info').textContent.includes('1600 frames')", 'disconnected source cannot apply a stale staged result');
  const saved = await readFile(join(root, 'recordings', 'index.json')).catch(() => null);
  console.log(`Private recording store ${saved ? 'index present' : 'write verified by UI'}`);
} finally {
  socket?.close(); browser?.kill(); await server?.close(); await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
}

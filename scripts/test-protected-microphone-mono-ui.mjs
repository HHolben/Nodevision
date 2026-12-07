// Nodevision/scripts/test-protected-microphone-mono-ui.mjs
// Probe native mono negotiation through protected controls using a generated mono fake microphone.
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchProtectedBrowser } from '../ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs';
import { encodeWav } from '../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { buildInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/ReleaseBuilder.mjs';

const packaged = process.env.NODEVISION_TEST_PACKAGED === '1', temp = await fs.mkdtemp('/tmp/nv-mono-ui-'); let launch, socket;
try {
  const samples = Float32Array.from({ length: 48000 }, (_, i) => .2 * Math.sin(2 * Math.PI * 440 * i / 48000));
  const input = path.join(temp, 'mono.wav'); await fs.writeFile(input, new Uint8Array(encodeWav({ sampleRate: 48000, channels: [samples] })));
  let launchBrowser = launchProtectedBrowser;
  if (packaged) { const release = path.join(temp, 'release'); await buildInstrumentationRelease(release); ({ launchProtectedBrowser: launchBrowser } = await import(pathToFileURL(path.join(release, 'ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs')))); }
  launch = await launchBrowser({ prebuilt: packaged, allowMicrophone: true, profileRoot: temp, browserArguments: ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${input}`, '--remote-debugging-port=0', '--window-size=1200,1400'] });
  let debug; for (let i = 0; i < 200 && !debug; i++) { try { debug = await fs.readFile(path.join(launch.profile, 'DevToolsActivePort'), 'utf8'); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!debug) throw Error('Browser debugging endpoint unavailable.');
  const [port, debugPath] = debug.split('\n'); socket = new WebSocket(`ws://127.0.0.1:${port}${debugPath}`);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let next = 0; const pending = new Map(); socket.onmessage = event => { const message = JSON.parse(event.data), item = pending.get(message.id); if (item) { pending.delete(message.id); message.error ? item.reject(Error(message.error.message)) : item.resolve(message.result); } };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++next; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page'), session = (await call('Target.attachToTarget', { targetId: target.targetId, flatten: true })).sessionId;
  await call('Browser.setPermission', { permission: { name: 'microphone' }, setting: 'granted', origin: new URL(launch.url).origin });
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, session); if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text); return result.result.value; };
  const wait = async (expression, label) => { for (let i = 0; i < 400; i++) { if (await evaluate(expression).catch(() => false)) return; await new Promise(resolve => setTimeout(resolve, 50)); } throw Error(`${label}: ${await evaluate("document.getElementById('status')?.textContent").catch(() => '')}`); };
  const click = async id => { await evaluate(`document.getElementById(${JSON.stringify(id)}).scrollIntoView({block:'center'})`); await evaluate('new Promise(requestAnimationFrame)'); const point = await evaluate(`(()=>{const r=document.getElementById(${JSON.stringify(id)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`); await call('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point }, session); await call('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point }, session); };
  await wait("document.readyState==='complete' && !!document.getElementById('enroll')", 'Recorder did not load');
  await evaluate("window.__streams=[];const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async options=>{const stream=await original(options);window.__streams.push(stream);return stream}");
  await click('enroll'); await wait("document.getElementById('enrollment-review').open", 'Enrollment did not open'); await click('enroll-approve');
  await wait("window.__streams[0]?.getTracks().every(t=>t.readyState==='ended') && [...document.getElementById('device-select').options].some(o=>o.value.startsWith('browser:')&&!o.disabled)", 'Fake microphone did not enroll');
  await evaluate("(()=>{const s=document.getElementById('device-select');s.value=[...s.options].find(o=>o.value.startsWith('browser:')&&!o.disabled).value;s.dispatchEvent(new Event('change'));document.getElementById('new-channels').value='1';document.getElementById('mic-channels').value='1';document.getElementById('mic-duration').value='3'})()");
  await click('new'); await click('record'); await wait("document.getElementById('review').open", 'Mono review did not open'); await click('approve');
  await wait("document.getElementById('status').textContent.includes('browser reported') || /^recording: [1-9]/.test(document.getElementById('status').textContent)", 'Mono request neither started nor reported a mismatch');
  const actual = await evaluate("({status:document.getElementById('status').textContent,settings:window.__streams[1]?.getAudioTracks()[0]?.getSettings().channelCount})");
  if (actual.status.includes('browser reported')) {
    await wait("window.__streams[1]?.getTracks().every(t=>t.readyState==='ended')", 'Rejected mono stream did not stop');
    if (!await evaluate("document.getElementById('document-info').textContent.includes('0 frames')")) throw Error('Rejected mono request changed the recording.');
    console.log('NV_MONO_UI ' + JSON.stringify({ packaged, result: 'native mono unavailable from fake endpoint; rejected without channel discard', reportedChannels: actual.settings, media: 'generated mono WAV through Chromium fake microphone' }));
  } else {
    if (actual.settings !== 1) throw Error('Mono capture started without a mono browser track.');
    await wait("(()=>{const m=document.getElementById('status').textContent.match(/^recording: (\\d+) frames/);return m && Number(m[1])>=48000})()", 'Mono capture did not reach one second');
    await click('stop'); await wait("document.getElementById('status').textContent.startsWith('review:')", 'Mono stop did not finish'); await click('apply');
    if (!await evaluate("/1 channel\\(s\\), \\d+ Hz, [1-9]\\d* frames/.test(document.getElementById('document-info').textContent)")) throw Error('Mono recording did not apply.');
    console.log('NV_MONO_UI ' + JSON.stringify({ packaged, result: 'native mono fake capture passed', reportedChannels: actual.settings, media: 'generated mono WAV through Chromium fake microphone' }));
  }
} finally { socket?.close(); await launch?.close().catch(() => {}); await fs.rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); }

// Nodevision/scripts/test-protected-microphone-ui.mjs
// This browser fixture exercises actual protected controls in a launcher-owned browser with Chromium fake media.

import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import { launchProtectedBrowser } from '../ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs';
import { encodeWav } from '../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { buildInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/ReleaseBuilder.mjs';

const seconds = Number(process.env.NODEVISION_UI_TEST_SECONDS || 1);
if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 30) throw Error('UI test duration must be 1 to 30 seconds');
const rate = Number(process.env.NODEVISION_UI_TEST_RATE || 48000);
if (![44100, 48000].includes(rate)) throw Error('UI test rate must be 44100 or 48000 Hz');
const packaged = process.env.NODEVISION_TEST_PACKAGED === '1';
const capacityTest = process.env.NODEVISION_UI_TEST_CAPACITY === '1';
const temp = await fs.mkdtemp('/tmp/nv-protected-mic-ui-');
let server, launch, socket, attacker;
try {
  const channels = [440, 880].map(frequency => Float32Array.from({ length: 48000 }, (_, i) => 0.2 * Math.sin(2 * Math.PI * frequency * i / 48000)));
  const input = path.join(temp, 'input.wav'); await fs.writeFile(input, new Uint8Array(encodeWav({ sampleRate: 48000, channels })));
  const downloads = path.join(temp, 'downloads'), storage = path.join(temp, 'recordings'); await fs.mkdir(downloads); await fs.mkdir(storage, { mode: 0o700 });
  let launchBrowser = launchProtectedBrowser;
  if (packaged) { const release = path.join(temp, 'release'); await buildInstrumentationRelease(release); ({ launchProtectedBrowser: launchBrowser } = await import(pathToFileURL(path.join(release, 'ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs')))); }
  launch = await launchBrowser({ prebuilt: packaged, allowMicrophone: true, profileRoot: temp, recordingDirectory: storage, browserArguments: ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${input}`, '--remote-debugging-port=0', '--window-size=1200,1400'] });
  server = launch; let debugFile;
  for (let i = 0; i < 200 && !debugFile; i++) { try { debugFile = await fs.readFile(path.join(launch.profile, 'DevToolsActivePort'), 'utf8'); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!debugFile) throw Error('Chromium debugging endpoint did not start');
  const [port, debugPath] = debugFile.split('\n'), endpoint = `ws://127.0.0.1:${port}${debugPath}`;
  socket = new WebSocket(endpoint); await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let nextId = 0; const pending = new Map(), trackStops = [];
  socket.onmessage = event => { const data = JSON.parse(event.data), item = pending.get(data.id); if (data.method === 'Runtime.bindingCalled' && data.params.name === '__nvTrackStopped') trackStops.push(data.params.payload); if (item) { pending.delete(data.id); data.error ? item.reject(Error(data.error.message)) : item.resolve(data.result); } };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++nextId; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page');
  const session = (await call('Target.attachToTarget', { targetId: target.targetId, flatten: true })).sessionId;
  await call('Browser.setPermission', { permission: { name: 'microphone' }, setting: 'granted', origin: new URL(server.url).origin });
  const evaluate = async expression => {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, session);
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const wait = async (expression, label, timeout = 10000) => {
    const end = Date.now() + timeout; let last;
    while (Date.now() < end) { try { if (await evaluate(expression)) return; last = await evaluate("document.getElementById('status')?.textContent"); } catch {} await new Promise(resolve => setTimeout(resolve, 50)); }
    throw Error(`${label}; status: ${last}`);
  };
  const click = async id => {
    await evaluate(`document.getElementById(${JSON.stringify(id)}).scrollIntoView({block:'center'})`);
    await evaluate('new Promise(requestAnimationFrame)');
    const point = await evaluate(`(()=>{const r=document.getElementById(${JSON.stringify(id)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point }, session);
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point }, session);
  };
  const checks = [], check = (value, label) => { if (!value) throw Error(label); checks.push(label); };
  await wait("document.readyState==='complete' && !!document.getElementById('enroll')", 'Protected UI did not load');
  await evaluate("window.__streams=[];window.__calls=0;const old=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async options=>{window.__calls++;const stream=await old(options);window.__streams.push(stream);if(window.__defer)await new Promise(resolve=>window.__releaseStream=resolve);return stream}");
  await evaluate("document.getElementById('enroll').click()");
  check(await evaluate("!document.getElementById('enrollment-review').open && window.__calls===0"), 'synthetic enrollment cannot open media');
  await click('enroll'); await wait("document.getElementById('enrollment-review').open", 'Enrollment review did not open');
  await click('enroll-approve');
  await wait("window.__calls===1 && window.__streams[0]?.getTracks().every(t=>t.readyState==='ended') && [...document.getElementById('device-select').options].some(o=>o.value.startsWith('browser:')&&!o.disabled)", 'Enrollment did not finish');
  check(true, 'trusted enrollment stops its temporary stream and exposes a specific fake microphone');
  await evaluate(`(()=>{const s=document.getElementById('device-select');s.value=[...s.options].find(o=>o.value.startsWith('browser:')&&!o.disabled).value;s.dispatchEvent(new Event('change'));document.getElementById('new-channels').value='2';document.getElementById('mic-channels').value='2';document.getElementById('mic-rate').value='${rate}';document.getElementById('mic-duration').value=${capacityTest ? seconds : seconds + 3}})()`);
  await click('new'); await click('record'); await wait("document.getElementById('review').open", 'Recording review did not open');
  check(await evaluate("document.getElementById('review-details').textContent.includes('input-1, input-2') && window.__calls===1"), 'review identifies both channels before capture');
  await evaluate("document.getElementById('approve').click()");
  check(await evaluate("document.getElementById('review').open && window.__calls===1"), 'synthetic approval cannot start microphone capture');
  await click('deny'); await wait("document.getElementById('status').textContent==='Acquisition denied.'", 'Recording denial did not finish');
  check(await evaluate('window.__calls===1'), 'denied recording does not request browser capture');
  await click('record'); await wait("document.getElementById('review').open", 'Second recording review did not open');
  await click('cancel-review'); await wait("document.getElementById('status').textContent==='Acquisition review cancelled.'", 'Recording review cancellation did not finish');
  check(await evaluate('window.__calls===1'), 'cancelled review does not request browser capture');
  await click('record'); await wait("document.getElementById('review').open", 'Third recording review did not open');
  await click('approve');
  if (capacityTest) await wait("document.getElementById('status').textContent.startsWith('review:')", 'Capacity-limited capture did not complete', (seconds + 20) * 1000);
  else await wait(`(()=>{const s=document.getElementById('status').textContent;const m=s.match(/^recording: (\\d+) frames/);return m && Number(m[1])>=${seconds * rate}})()`, 'Sustained capture did not reach target', (seconds + 20) * 1000);
  const configuration = await evaluate("document.getElementById('mic-configuration').textContent");
  check(/Browser track: 2 channel\(s\), \d+ Hz/.test(configuration) && configuration.includes(`AudioContext: ${rate} Hz`) && configuration.includes('worklet input: 2 channel(s)') && configuration.includes('hints, not guarantees'), `protected controls report actual track and worklet configuration and qualify capability hints: ${configuration}`);
  if (!capacityTest) { await click('stop'); await wait("document.getElementById('status').textContent.startsWith('review:')", 'Stopped capture did not enter review'); }
  const captured = await evaluate("Number(document.getElementById('status').textContent.match(/^review: (\\d+) frames/)[1])");
  if (capacityTest) check(captured === seconds * rate, 'capacity-limited acquisition accepts exactly the configured frame count');
  check(captured >= seconds * rate && await evaluate("window.__calls===2 && window.__streams[1].getTracks().every(t=>t.readyState==='ended')"), 'production controls capture sustained PCM and stop fake tracks');
  const written = Math.round(captured * 48000 / rate);
  await click('apply'); await wait(`document.getElementById('document-info').textContent.includes('${written} frames')`, 'Apply did not update the WAV');
  await click('undo'); check(await evaluate("document.getElementById('document-info').textContent.includes('0 frames')"), 'undo removes microphone recording');
  await click('redo'); check(await evaluate(`document.getElementById('document-info').textContent.includes('${written} frames')`), 'redo restores microphone recording');
  await click('private-save'); await wait("document.getElementById('status').textContent==='Private recording saved.' && document.getElementById('private-recordings').options.length===1", 'Microphone recording did not save privately');
  await evaluate('window.confirm=()=>true'); await click('new'); await click('private-open');
  await wait(`document.getElementById('document-info').textContent.includes('${written} frames') && document.getElementById('status').textContent==='Opened a private recording.'`, 'Microphone recording did not reopen privately');
  checks.push('microphone recording saves and reopens through the protected controls');
  await click('prepare-playback'); await evaluate("document.getElementById('playback').muted=true"); await click('play');
  await wait("document.getElementById('status').textContent==='Playing the recording in this window.'", 'Muted playback did not start'); await click('pause');
  checks.push('protected recording plays with muted output');
  await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await evaluate('window.confirm=()=>true'); await click('export');
  const exported = path.join(downloads, 'nodevision-recording.wav'); let bytes;
  for (let i = 0; i < 200 && !bytes; i++) { try { bytes = await fs.readFile(exported); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  check(Boolean(bytes) && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.readUInt16LE(22) === 2 && bytes.readUInt32LE(24) === 48000 && bytes.readUInt32LE(40) === written * 4 && bytes.subarray(44).some(value => value !== 0), 'explicit export contains nonzero stereo PCM with the converted frame count');
  const start = Math.min(4096, Math.floor(written / 4)), sampleCount = Math.min(24000, written - start);
  const tones = [0, 1].map(channel => [440, 880].map(frequency => {
    let sine = 0, cosine = 0; for (let i = 0; i < sampleCount; i++) { const sample = bytes.readInt16LE(44 + (start + i) * 4 + channel * 2); sine += sample * Math.sin(2 * Math.PI * frequency * i / 48000); cosine += sample * Math.cos(2 * Math.PI * frequency * i / 48000); } return Math.hypot(sine, cosine);
  }));
  check(tones[0][0] > tones[0][1] * 2 && tones[1][1] > tones[1][0] * 2, 'independent PCM inspection confirms stereo channel order and signal frequencies');
  await call('DOM.enable', {}, session); const root = await call('DOM.getDocument', {}, session);
  const file = await call('DOM.querySelector', { nodeId: root.root.nodeId, selector: '#open' }, session);
  await call('DOM.setFileInputFiles', { nodeId: file.nodeId, files: [exported] }, session);
  await wait("document.getElementById('status').textContent.includes('Opened an in-memory PCM16 WAV copy')", 'Exported WAV did not reopen');
  check(await evaluate(`document.getElementById('document-info').textContent.includes('${written} frames')`), 'explicitly selected exported copy reopens');
  await click('record'); await wait("document.getElementById('review').open", 'Revocation review did not open'); await click('approve');
  await wait("(()=>{const m=document.getElementById('status').textContent.match(/^recording: (\\d+) frames/);return m && Number(m[1])>0})()", 'Revocation capture did not start');
  await click('revoke'); await wait("document.getElementById('status').textContent.includes('Acquisition revoked')", 'Revocation did not finish');
  check(await evaluate(`window.__calls===3 && window.__streams[2].getTracks().every(t=>t.readyState==='ended') && document.getElementById('document-info').textContent.includes('${written} frames')`), 'revocation stops fake tracks and discards pending samples');
  await click('record'); await wait("document.getElementById('review').open", 'Discard review did not open'); await click('approve');
  await wait("(()=>{const m=document.getElementById('status').textContent.match(/^recording: (\\d+) frames/);return m && Number(m[1])>0})()", 'Discard capture did not start');
  await click('discard'); await wait("document.getElementById('status').textContent.includes('Recording discarded') && window.__streams[3].getTracks().every(t=>t.readyState==='ended')", 'Discard did not stop the track');
  check(await evaluate(`window.__calls===4 && document.getElementById('document-info').textContent.includes('${written} frames')`), 'discard stops fake tracks and preserves the committed document');
  await click('record'); await wait("document.getElementById('review').open", 'Device-loss review did not open'); await click('approve');
  await wait("(()=>{const m=document.getElementById('status').textContent.match(/^recording: (\\d+) frames/);return m && Number(m[1])>0})()", 'Device-loss capture did not start');
  await evaluate("navigator.mediaDevices.dispatchEvent(new Event('devicechange'))");
  await wait("window.__streams[4]?.getTracks().every(t=>t.readyState==='ended')", 'Device change did not stop the track');
  await wait("document.getElementById('status').textContent.startsWith('idle:')", 'Device-change cleanup did not complete');
  check(await evaluate(`document.getElementById('document-info').textContent.includes('${written} frames')`), 'device change stops capture without applying pending samples');
  await evaluate("document.getElementById('new-channels').value='1';document.getElementById('mic-channels').value='1'"); await click('new');
  await click('record'); await wait("document.getElementById('review').open", 'Mono mismatch review did not open'); await click('approve');
  await wait("document.getElementById('status').textContent.includes('browser reported 2')", 'Actual channel mismatch was not reported');
  check(await evaluate("(()=>{const t=document.getElementById('mic-configuration').textContent;return t.includes('Browser track: 2 channel(s)') && t.includes('worklet input: not received') && t.includes('hints, not guarantees')})()"), 'channel mismatch preserves actual configuration and capability hints for review');
  check(await evaluate("window.__calls===6 && window.__streams[5].getTracks().every(t=>t.readyState==='ended') && document.getElementById('document-info').textContent.includes('0 frames')"), 'channel mismatch reports the actual count and does not record or discard a channel');
  await evaluate('window.__defer=true'); await click('enroll'); await wait("document.getElementById('enrollment-review').open", 'Late-enrollment review did not open'); await click('enroll-approve');
  await wait("window.__calls===7 && !!window.__releaseStream", 'Deferred enrollment stream did not arrive');
  await click('enroll-cancel'); await evaluate('window.__releaseStream()');
  await wait("window.__streams[6]?.getTracks().every(t=>t.readyState==='ended')", 'Cancelled late enrollment stream was not stopped');
  checks.push('cancelled enrollment stops a late fake stream');
  await evaluate('window.__defer=false');
  await call('Browser.setPermission', { permission: { name: 'microphone' }, setting: 'denied', origin: new URL(server.url).origin });
  await click('enroll'); await wait("document.getElementById('enrollment-review').open", 'Permission-denial enrollment review did not open'); await click('enroll-approve');
  await wait("document.getElementById('status').textContent.includes('permission-denied')", 'Browser microphone denial was not reported');
  check(await evaluate('window.__calls===8 && window.__streams.length===7'), 'browser permission denial does not create a stream');
  for (const [url, label] of [[server.launchUrl, 'launch credential'], [server.url, 'protected document URL']]) {
    const reopened = await call('Target.createTarget', { url });
    const other = (await call('Target.attachToTarget', { targetId: reopened.targetId, flatten: true })).sessionId;
    let state;
    for (let i = 0; i < 100; i++) {
      const probe = await call('Runtime.evaluate', { expression: `({url:location.href,ready:document.readyState,hasRecorder:!!document.getElementById('record')})`, returnByValue: true }, other).catch(() => null);
      state = probe?.result?.value; if ([url, 'chrome-error://chromewebdata/'].includes(state?.url) && state.ready === 'complete') break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    check([url, 'chrome-error://chromewebdata/'].includes(state?.url) && state.ready === 'complete' && !state.hasRecorder, `replayed ${label} cannot reopen protected controls (${JSON.stringify(state)})`);
    await call('Target.closeTarget', { targetId: reopened.targetId });
  }
  await call('Target.activateTarget', { targetId: target.targetId });
  await call('Browser.setPermission', { permission: { name: 'microphone' }, setting: 'granted', origin: new URL(server.url).origin });
  await click('enroll'); await wait("document.getElementById('enrollment-review').open", 'Closure-test enrollment review did not open'); await click('enroll-approve');
  await wait("window.__calls===9 && window.__streams[7]?.getTracks().every(t=>t.readyState==='ended') && [...document.getElementById('device-select').options].some(o=>o.value.startsWith('browser:')&&!o.disabled)", 'Closure-test enrollment did not finish');
  await evaluate("(()=>{const s=document.getElementById('device-select');s.value=[...s.options].find(o=>o.value.startsWith('browser:')&&!o.disabled).value;s.dispatchEvent(new Event('change'));document.getElementById('new-channels').value='2';document.getElementById('mic-channels').value='2';document.getElementById('mic-duration').value='30'})()");
  await click('new');
  await evaluate('window.__defer=true;window.__releaseStream=null');
  await click('record'); await wait("document.getElementById('review').open", 'Startup-cancellation review did not open'); await click('approve');
  await wait("window.__calls===10 && !!window.__releaseStream", 'Deferred recording stream did not arrive');
  await click('discard'); await evaluate("document.getElementById('record').click()");
  check(await evaluate("!document.getElementById('review').open && window.__calls===10 && document.getElementById('status').textContent.includes('Finish or discard')"), 'a new recording cannot race pending device cleanup');
  await evaluate('window.__releaseStream();window.__defer=false');
  await wait("window.__streams[8]?.getTracks().every(t=>t.readyState==='ended') && document.getElementById('status').textContent.includes('Recording discarded.')", 'Cancelled startup stream was not stopped');
  check(await evaluate("document.getElementById('document-info').textContent.includes('0 frames')"), 'discard during initialization stops the late stream without applying samples');
  await call('Runtime.addBinding', { name: '__nvTrackStopped' }, session);
  await evaluate("(()=>{const stop=MediaStreamTrack.prototype.stop;MediaStreamTrack.prototype.stop=function(){stop.call(this);window.__nvTrackStopped(this.readyState)}})()");
  await click('record'); await wait("document.getElementById('review').open", 'Closure-test recording review did not open'); await click('approve');
  await wait("(()=>{const m=document.getElementById('status').textContent.match(/^recording: (\\d+) frames/);return m && Number(m[1])>0})()", 'Closure-test capture did not start');
  attacker = http.createServer((_req, res) => { res.setHeader('content-type', 'text/html'); res.end('<title>Untrusted test context</title>'); });
  await new Promise((resolve, reject) => { attacker.once('error', reject); attacker.listen(0, '127.0.0.1', resolve); });
  const adversary = await call('Target.createTarget', { url: `http://127.0.0.1:${attacker.address().port}/` });
  const adversarySession = (await call('Target.attachToTarget', { targetId: adversary.targetId, flatten: true })).sessionId;
  let attack;
  for (let i = 0; i < 100 && !attack; i++) {
    const result = await call('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async()=>{if(!document.body)return null;let read=false,frameRead=false;try{await fetch(${JSON.stringify(server.url)});read=true}catch{}const f=document.createElement('iframe');f.src=${JSON.stringify(server.url)};document.body.append(f);await new Promise(r=>setTimeout(r,300));try{frameRead=!!f.contentWindow.document.body}catch{}f.contentWindow?.postMessage({operation:'approve'},'*');return {read,frameRead}})()` }, adversarySession).catch(() => null);
    attack = result?.result?.value; if (!attack) await new Promise(resolve => setTimeout(resolve, 50));
  }
  check(attack && !attack.read && !attack.frameRead, 'a cross-origin context cannot fetch or inspect the protected window during capture');
  await call('Target.closeTarget', { targetId: adversary.targetId }); await call('Target.activateTarget', { targetId: target.targetId });
  const activeCapture = await evaluate("({noOpener:window.opener===null,tracks:window.__streams[9].getTracks().map(t=>t.readyState),status:document.getElementById('status').textContent})");
  check(activeCapture.noOpener && activeCapture.tracks.length > 0 && activeCapture.tracks.every(state => state === 'live'), `protected capture has no opener and remains active after the cross-origin probe (${JSON.stringify(activeCapture)})`);
  await call('Target.closeTarget', { targetId: target.targetId });
  for (let i = 0; i < 100 && !trackStops.includes('ended'); i++) await new Promise(resolve => setTimeout(resolve, 50));
  check(trackStops.includes('ended'), 'closing the protected window stops its active fake microphone track');
  console.log('NV_PROTECTED_MICROPHONE_UI ' + JSON.stringify({ checks, packaged, capturedFrames: captured, sampleRate: rate, wavFrames: written, wavRate: 48000, channels: 2, seconds: captured / rate, media: 'Chromium fake microphone', policy: 'launcher-owned protected server enabled for fake-media test', audibleOutput: 'not tested; playback muted' }));
} finally {
  socket?.close(); attacker?.closeAllConnections(); if (attacker?.listening) await new Promise(resolve => attacker.close(resolve)); await launch?.close(); await fs.rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
}

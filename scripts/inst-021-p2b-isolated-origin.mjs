// Nodevision/scripts/inst-021-p2b-isolated-origin.mjs
// Verify isolated browser authorization using Chromium's fake microphone only.
import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { startBrowserMicrophoneOrigin } from '../ApplicationSystem/Instrumentation/BrowserMicrophoneOrigin.mjs';
import { stopBrowser } from './r1/stop-browser.mjs';
import { encodeWav } from '../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';

const temp = await mkdtemp('/tmp/nv-p2b-isolated-'); let browser, ws, attacker, authority, deniedAuthority;
try {
  authority = await startBrowserMicrophoneOrigin();
  attacker = createServer((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>Untrusted workspace fixture</title>'));
  await new Promise((resolve, reject) => attacker.once('error', reject).listen(0, '127.0.0.1', resolve));
  const attackerUrl = `http://127.0.0.1:${attacker.address().port}/`;
  const fixture = `${temp}/fake-input.wav`, rate = 48000;
  const channels = [440, 880].map(frequency => Float32Array.from({ length: rate }, (_, frame) => .3 * Math.sin(2 * Math.PI * frequency * frame / rate)));
  await writeFile(fixture, Buffer.from(encodeWav({ sampleRate: rate, channels })));
  browser = spawn('/usr/bin/chromium', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${fixture}`, '--remote-debugging-port=0', `--user-data-dir=${temp}/browser`, attackerUrl], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output = ''; const timer = setTimeout(() => reject(Error('Chromium startup timed out.')), 20000); browser.stderr.on('data', data => { output += data; const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timer); resolve(match[1]); } }); browser.once('exit', () => reject(Error('Chromium exited.'))); });
  ws = new WebSocket(endpoint); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0; const pending = new Map();
  ws.onmessage = event => { const message = JSON.parse(event.data), item = pending.get(message.id); if (item) { pending.delete(message.id); clearTimeout(item.timer); message.error ? item.reject(Error(message.error.message)) : item.resolve(message.result); } };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error(`${method} timed out.`)); }, 30000); pending.set(id, { resolve, reject, timer }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const root = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page');
  const { sessionId } = await call('Target.attachToTarget', { targetId: root.targetId, flatten: true });
  await call('Page.navigate', { url: attackerUrl }, sessionId);
  for (let i = 0; i < 200; i++) { const state = await call('Runtime.evaluate', { expression: `location.href === ${JSON.stringify(attackerUrl)} && document.readyState === 'complete'`, returnByValue: true }, sessionId).catch(() => ({})); if (state.result?.value) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  const launch = JSON.stringify(authority.launchUrl);
  const attempt = await call('Runtime.evaluate', { expression: `(async()=>{try{await fetch(${launch});return false}catch{return true}})()`, awaitPromise: true, returnByValue: true }, sessionId);
  if (attempt.result?.value !== true) throw Error('Cross-origin fetch unexpectedly succeeded.');
  const frame = await call('Runtime.evaluate', { expression: `(async()=>{const frame=document.createElement('iframe');frame.src=${launch};document.body.append(frame);await new Promise((resolve,reject)=>{frame.onload=resolve;setTimeout(()=>reject(Error('Frame timed out')),5000)});let readable;try{readable=frame.contentWindow.document.body.textContent}catch{readable='cross-origin'}frame.remove();return readable})()`, awaitPromise: true, returnByValue: true }, sessionId);
  if (frame.result?.value !== 'cross-origin') throw Error('Untrusted frame could read the isolated surface.');
  await call('Runtime.evaluate', { expression: `window.open(${launch}, '_blank') !== null`, userGesture: true, returnByValue: true }, sessionId);
  let target;
  for (let i = 0; i < 200; i++) { target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page' && item.url.startsWith(new URL(authority.launchUrl).origin + '/session/')); if (target) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!target) throw Error('Isolated window did not open.');
  const isolated = (await call('Target.attachToTarget', { targetId: target.targetId, flatten: true })).sessionId;
  const result = await call('Runtime.evaluate', { expression: `({openerSevered:window.opener===null, secureContext:isSecureContext, microphoneRestrictedToOrigin:(document.permissionsPolicy || document.featurePolicy).allowsFeature('microphone'), page:document.body.textContent.includes('not available yet')})`, returnByValue: true }, isolated);
  if (!result.result?.value || Object.values(result.result.value).some(value => value !== true)) throw Error(`Browser origin isolation check failed: ${JSON.stringify(result)}.`);
  const scriptUrl = JSON.stringify(new URL('app.js', target.url).href);
  const assetAttempt = await call('Runtime.evaluate', { expression: `(async()=>{try{await import(${scriptUrl});return false}catch{return true}})()`, awaitPromise: true, returnByValue: true }, sessionId);
  if (assetAttempt.result?.value !== true) throw Error('Untrusted origin imported an isolated asset.');
  await call('Browser.setPermission', { permission: { name: 'microphone' }, setting: 'granted', origin: new URL(target.url).origin });
  const permission = await call('Runtime.evaluate', { expression: `(async()=>(await navigator.permissions.query({name:'microphone'})).state)()`, awaitPromise: true, returnByValue: true }, sessionId);
  if (permission.result?.value === 'granted') throw Error('The untrusted workspace inherited isolated microphone permission.');
  const setup = await call('Runtime.evaluate', { expression: `(async()=>{const devices=(await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='audioinput');if(!devices.length||devices.some(d=>!/fake/i.test(d.label)))throw Error('Expected only Chromium fake microphone inputs.');const media=navigator.mediaDevices, original=media.getUserMedia.bind(media);window.testTracks=[];media.getUserMedia=async(...args)=>{const stream=await original(...args);window.testTracks.push(...stream.getTracks());return stream};const rect=document.querySelector('#discover').getBoundingClientRect();return {x:rect.x+rect.width/2,y:rect.y+rect.height/2}})()`, awaitPromise: true, returnByValue: true }, isolated);
  if (!setup.result?.value) throw Error(`Could not verify fake microphone inventory: ${JSON.stringify(setup)}.`);
  const { x, y } = setup.result.value;
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }, isolated);
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }, isolated);
  let discovery;
  for (let i = 0; i < 200; i++) { discovery = await call('Runtime.evaluate', { expression: `({status:document.querySelector('#status').textContent, tracks:window.testTracks.map(track=>({label:track.label,state:track.readyState})), choices:document.querySelector('#microphone').options.length})`, returnByValue: true }, isolated); if (discovery.result?.value?.choices > 1) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  const info = discovery.result?.value;
  if (!info || info.choices < 2 || info.tracks.length !== 1 || info.tracks.some(track => !/fake/i.test(track.label) || track.state !== 'ended')) throw Error(`Fake discovery or temporary-track cleanup failed: ${JSON.stringify(info)}.`);
  const authorize = await call('Runtime.evaluate', { expression: `(()=>{const select=document.querySelector('#microphone');select.selectedIndex=1;select.dispatchEvent(new Event('change'));const channels=document.querySelector('#channels');channels.value='2';channels.dispatchEvent(new Event('change'));const button=document.querySelector('#authorize'),rect=button.getBoundingClientRect();return {enabled:!button.disabled,x:rect.x+rect.width/2,y:rect.y+rect.height/2}})()`, returnByValue: true }, isolated);
  const point = authorize.result?.value; if (!point?.enabled) throw Error('Explicit microphone authorization was not enabled.');
  await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', clickCount: 1 }, isolated);
  await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x, y: point.y, button: 'left', clickCount: 1 }, isolated);
  let selection;
  for (let i = 0; i < 200; i++) { selection = await call('Runtime.evaluate', { expression: `({status:document.querySelector('#status').textContent, tracks:window.testTracks.length})`, returnByValue: true }, isolated); if (selection.result?.value?.status.includes('Microphone authorized')) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!selection.result?.value?.status.includes('Microphone authorized') || selection.result.value.tracks !== 1) throw Error(`Fake microphone selection failed or started capture: ${JSON.stringify(selection.result?.value)}.`);
  async function click(selector, session = isolated) {
    const position = await call('Runtime.evaluate', { expression: `(()=>{const b=document.querySelector(${JSON.stringify(selector)}),r=b.getBoundingClientRect();return {enabled:!b.disabled,x:r.x+r.width/2,y:r.y+r.height/2}})()`, returnByValue: true }, session);
    const p = position.result?.value; if (!p?.enabled) throw Error(`${selector} is disabled.`);
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', x: p.x, y: p.y, button: 'left', clickCount: 1 }, session);
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', x: p.x, y: p.y, button: 'left', clickCount: 1 }, session);
  }
  await click('#record'); let capture;
  for (let i = 0; i < 200; i++) { capture = await call('Runtime.evaluate', { expression: `({status:document.querySelector('#capture-status').textContent, tracks:window.testTracks.map(track=>({label:track.label,state:track.readyState}))})`, returnByValue: true }, isolated); if (/recording: [1-9]/.test(capture.result?.value?.status || '')) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!/recording: [1-9]/.test(capture.result?.value?.status || '') || capture.result.value.tracks.length !== 2 || capture.result.value.tracks.some(track => !/fake/i.test(track.label))) throw Error(`Fake capture did not start: ${JSON.stringify(capture.result?.value)}.`);
  await click('#stop'); let stopped;
  for (let i = 0; i < 200; i++) { stopped = await call('Runtime.evaluate', { expression: `(()=>{const canvas=document.querySelector('#preview'),pixels=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;let ink=0;for(let y=0;y<canvas.height;y++)if(Math.abs(y-canvas.height/2)>3)for(let x=0;x<canvas.width;x++)if(pixels[(y*canvas.width+x)*4+3])ink++;return {frames:Number(canvas.dataset.frames||0),ink,status:document.querySelector('#capture-status').textContent,tracks:window.testTracks.map(track=>track.readyState)}})()`, returnByValue: true }, isolated); if (stopped.result?.value?.frames > 0) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!(stopped.result?.value?.frames > 0) || !(stopped.result.value.ink > 0) || stopped.result.value.tracks.some(state => state !== 'ended')) throw Error(`Fake capture preview or cleanup failed: ${JSON.stringify(stopped.result?.value)}.`);
  await click('#cancel');
  await call('Runtime.evaluate', { expression: `document.querySelector('#duration').value='0.2'` }, isolated);
  await click('#record'); let timed;
  for (let i = 0; i < 200; i++) { timed = await call('Runtime.evaluate', { expression: `({frames:Number(document.querySelector('#preview').dataset.frames||0),status:document.querySelector('#capture-status').textContent,tracks:window.testTracks.map(track=>track.readyState)})`, returnByValue: true }, isolated); if (timed.result?.value?.frames > 0) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  if (timed.result?.value?.frames !== 9600 || timed.result.value.tracks.some(state => state !== 'ended')) throw Error(`Timed fake capture did not finish cleanly: ${JSON.stringify(timed.result?.value)}.`);
  await click('#cancel');
  await call('Runtime.evaluate', { expression: `document.querySelector('#duration').value='5'` }, isolated);
  await click('#record');
  for (let i = 0; i < 200; i++) { capture = await call('Runtime.evaluate', { expression: `({status:document.querySelector('#capture-status').textContent,tracks:window.testTracks.length})`, returnByValue: true }, isolated); if (/recording: [1-9]/.test(capture.result?.value?.status || '')) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!/recording: [1-9]/.test(capture.result?.value?.status || '')) throw Error(`Cancellable fake capture did not start: ${JSON.stringify(capture.result?.value)}.`);
  await click('#cancel');
  const cancelled = await call('Runtime.evaluate', { expression: `({preview:document.querySelector('#preview').dataset.frames||null,tracks:window.testTracks.map(track=>track.readyState)})`, returnByValue: true }, isolated);
  if (cancelled.result?.value?.preview !== null || cancelled.result.value.tracks.some(state => state !== 'ended')) throw Error(`Cancelled fake capture retained data or a track: ${JSON.stringify(cancelled.result?.value)}.`);
  await click('#discover');
  for (let i = 0; i < 200; i++) { discovery = await call('Runtime.evaluate', { expression: `({choices:document.querySelector('#microphone').options.length,disabled:document.querySelector('#microphone').disabled,tracks:window.testTracks.map(track=>({label:track.label,state:track.readyState}))})`, returnByValue: true }, isolated); if (discovery.result?.value?.choices > 1 && !discovery.result.value.disabled) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  if (discovery.result?.value?.tracks.some(track => !/fake/i.test(track.label) || track.state !== 'ended')) throw Error('Reauthorization did not stop every fake track.');
  await call('Runtime.evaluate', { expression: `(()=>{const select=document.querySelector('#microphone');select.selectedIndex=1;select.dispatchEvent(new Event('change'));const channels=document.querySelector('#channels');channels.value='mix';channels.dispatchEvent(new Event('change'));document.querySelector('#duration').value='0.2'})()` }, isolated);
  await click('#authorize');
  for (let i = 0; i < 200; i++) { selection = await call('Runtime.evaluate', { expression: `document.querySelector('#status').textContent`, returnByValue: true }, isolated); if (selection.result?.value?.includes('Microphone authorized')) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!selection.result?.value?.includes('Microphone authorized')) throw Error('Stereo-to-mono selection was not authorized.');
  await click('#record'); let mixed;
  for (let i = 0; i < 200; i++) { mixed = await call('Runtime.evaluate', { expression: `({frames:Number(document.querySelector('#preview').dataset.frames||0),channels:Number(document.querySelector('#preview').dataset.channels||0),status:document.querySelector('#capture-status').textContent,tracks:window.testTracks.map(track=>track.readyState)})`, returnByValue: true }, isolated); if (mixed.result?.value?.frames > 0) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  if (mixed.result?.value?.frames !== 9600 || mixed.result.value.channels !== 1 || mixed.result.value.tracks.some(state => state !== 'ended')) throw Error(`Explicit fake stereo-to-mono capture failed: ${JSON.stringify(mixed.result?.value)}.`);
  deniedAuthority = await startBrowserMicrophoneOrigin();
  await call('Browser.setPermission', { permission: { name: 'microphone' }, setting: 'denied', origin: new URL(deniedAuthority.launchUrl).origin });
  const deniedTarget = await call('Target.createTarget', { url: deniedAuthority.launchUrl });
  const deniedSession = (await call('Target.attachToTarget', { targetId: deniedTarget.targetId, flatten: true })).sessionId;
  for (let i = 0; i < 200; i++) { const state = await call('Runtime.evaluate', { expression: `Boolean(document.querySelector('#discover')) && document.readyState === 'complete'`, returnByValue: true }, deniedSession).catch(() => ({})); if (state.result?.value) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  await click('#discover', deniedSession); let denial;
  for (let i = 0; i < 200; i++) { denial = await call('Runtime.evaluate', { expression: `({status:document.querySelector('#status').textContent,recordDisabled:document.querySelector('#record').disabled})`, returnByValue: true }, deniedSession); if (denial.result?.value?.status.includes('permission-denied')) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  if (!denial.result?.value?.status.includes('permission-denied') || !denial.result.value.recordDisabled) throw Error(`Browser permission denial was not enforced: ${JSON.stringify(denial.result?.value)}.`);
  console.log('NV_P2B_ISOLATED_ORIGIN ' + JSON.stringify({ ...result.result.value, untrustedFrameBlocked: true, untrustedImportBlocked: true, workspacePermission: permission.result?.value, fakeDiscoveryTrackStopped: true, fakeSelectionAuthorized: true, fakeEarlyStopPreviewFrames: stopped.result.value.frames, fakeTimedFrames: timed.result.value.frames, fakeCancellationClean: true, explicitStereoToMono: true, permissionDenialEnforced: true }));
} finally {
  ws?.close(); await stopBrowser(browser); await authority?.close(); await deniedAuthority?.close();
  if (attacker) await new Promise(resolve => attacker.close(resolve));
  await rm(temp, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
}

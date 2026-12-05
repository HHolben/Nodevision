// Nodevision/scripts/test-protected-recording-ui.mjs
// Exercise protected recorder controls against disposable filesystem storage in source or packaged mode.
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/ReleaseBuilder.mjs';
import { createProtectedRecordingStore } from '../ApplicationSystem/Instrumentation/storage/ProtectedRecordingStore.mjs';
import { encodeWav } from '../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';

const packaged = process.env.NODEVISION_TEST_PACKAGED === '1', temp = await fs.mkdtemp('/tmp/nv-record-ui-');
const storage = path.join(temp, 'recordings'), downloads = path.join(temp, 'downloads');
let launch, socket;
try {
  await fs.mkdir(storage, { mode: 0o700 }); await fs.mkdir(downloads);
  let launchBrowser;
  if (packaged) {
    const release = path.join(temp, 'release'); await buildInstrumentationRelease(release);
    ({ launchProtectedBrowser: launchBrowser } = await import(pathToFileURL(path.join(release, 'ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs'))));
  } else ({ launchProtectedBrowser: launchBrowser } = await import('../ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs'));
  let call, evaluate, wait, click, session;
  async function open() {
    launch = await launchBrowser({ prebuilt: packaged, recordingDirectory: storage, profileRoot: temp, browserArguments: ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--remote-debugging-port=0', '--window-size=1200,1400'] });
    let debug; for (let i = 0; i < 200 && !debug; i++) { try { debug = await fs.readFile(path.join(launch.profile, 'DevToolsActivePort'), 'utf8'); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
    if (!debug) throw Error('Browser debugging endpoint unavailable.');
    const [port, debugPath] = debug.split('\n'); socket = new WebSocket(`ws://127.0.0.1:${port}${debugPath}`);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let next = 0; const pending = new Map();
    socket.onmessage = event => { const data = JSON.parse(event.data), item = pending.get(data.id); if (item) { pending.delete(data.id); data.error ? item.reject(Error(data.error.message)) : item.resolve(data.result); } };
    call = (method, params = {}, sid) => new Promise((resolve, reject) => { const id = ++next; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params, ...(sid ? { sessionId: sid } : {}) })); });
    const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page');
    session = (await call('Target.attachToTarget', { targetId: target.targetId, flatten: true })).sessionId;
    evaluate = async expression => { const value = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, session); if (value.exceptionDetails) throw Error(value.exceptionDetails.exception?.description || value.exceptionDetails.text); return value.result.value; };
    wait = async (expression, label) => { for (let i = 0; i < 300; i++) { if (await evaluate(expression).catch(() => false)) return; await new Promise(resolve => setTimeout(resolve, 50)); } throw Error(`${label}: ${await evaluate("document.getElementById('status')?.textContent").catch(() => '')}`); };
    click = async id => { await evaluate(`document.getElementById(${JSON.stringify(id)}).scrollIntoView({block:'center'})`); await evaluate('new Promise(requestAnimationFrame)'); const point = await evaluate(`(()=>{const r=document.getElementById(${JSON.stringify(id)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`); await call('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point }, session); await call('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point }, session); };
    await wait("document.readyState==='complete' && !!document.getElementById('private-save')", 'Protected recorder did not load');
    await evaluate('window.confirm=()=>true'); await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  }
  async function close() { socket?.close(); socket = null; await launch.close(); launch = null; }
  const checks = [], check = (value, label) => { if (!value) throw Error(label); checks.push(label); };
  async function capture() {
    await click('record'); await wait("document.getElementById('review').open", 'Review did not open'); await click('approve');
    await wait("document.getElementById('status').textContent.startsWith('review:')", 'Simulation did not finish'); await click('apply');
  }
  await open();
  await click('virtual-connect'); await wait("document.getElementById('virtual-review').open", 'Virtual connection review did not open');
  check(await evaluate("document.getElementById('virtual-review-details').textContent.includes('Subscribe to knob-1') && document.getElementById('virtual-review-details').textContent.includes('lamp-1')"), 'virtual review identifies both capability endpoints');
  await evaluate("document.getElementById('virtual-approve').click()");
  check(await evaluate("document.getElementById('virtual-review').open"), 'synthetic virtual approval is refused');
  await click('virtual-approve'); await wait("document.getElementById('virtual-control-status').textContent.includes('active')", 'Virtual connection was not approved');
  await evaluate("document.getElementById('virtual-knob').focus()");
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 }, session);
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 }, session);
  check(await evaluate("document.getElementById('virtual-knob-value').textContent==='1 %' && document.getElementById('virtual-lamp-value').textContent.includes('1%')"), 'keyboard knob input changes authorized lamp brightness');
  await click('virtual-knob');
  check(await evaluate("(()=>{const v=Number(document.getElementById('virtual-knob').getAttribute('aria-valuenow'));return v>1 && document.getElementById('virtual-lamp-value').textContent.startsWith(v+'%')})()"), 'pointer input changes the rotary knob and connected lamp');
  await click('virtual-revoke'); check(await evaluate("document.getElementById('virtual-lamp-value').textContent.includes('0% brightness · safe off')"), 'revocation returns the lamp to its safe off state');
  await click('virtual-connect'); await click('virtual-approve'); await wait("document.getElementById('virtual-control-status').textContent.includes('active')", 'Virtual connection did not reauthorize');
  await click('virtual-dispose-knob'); check(await evaluate("document.getElementById('virtual-lamp-value').textContent.includes('safe off') && document.getElementById('virtual-knob-select').options.length===1"), 'disposing a knob closes its connection and makes the lamp safe');
  await evaluate("document.getElementById('virtual-lamp-select').value='lamp-2';document.getElementById('virtual-lamp-select').dispatchEvent(new Event('change'))");
  await click('virtual-connect'); await click('virtual-approve'); await wait("document.getElementById('virtual-control-status').textContent.includes('active')", 'Second independent connection did not start');
  await evaluate("document.getElementById('virtual-knob').focus()");
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 }, session);
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 }, session);
  check(await evaluate("document.getElementById('virtual-lamp-value').textContent.includes('1%')"), 'second independent knob and lamp operate through their own reviewed connection');
  await click('virtual-dispose-lamp'); check(await evaluate("document.getElementById('virtual-lamp-select').options.length===1 && document.getElementById('virtual-lamp-value').textContent.includes('safe off')"), 'disposing a lamp closes its connection and leaves the remaining lamp off');
  await evaluate("document.getElementById('scope-instrument').value='mock';document.getElementById('scope-channel').value='both'");
  await click('scope-start'); await wait("document.getElementById('scope-review').open", 'Synchronized scope review did not open');
  check(await evaluate("document.getElementById('scope-review-details').textContent.includes('CH1 + CH2 (shared clock)')"), 'scope review names both synchronized channels');
  await click('scope-approve'); await wait("document.getElementById('scope-status').textContent.includes('Acquisition completed')", 'Synchronized scope acquisition failed');
  check(await evaluate("document.getElementById('scope-view').textContent.includes('CH1 + CH2') && document.getElementById('scope-info').textContent.includes('90°')"), 'scope renders two shared-clock phase-related traces');
  await click('scope-export'); let csv;
  for (let i = 0; i < 200 && !csv; i++) { try { csv = await fs.readFile(path.join(downloads, 'nodevision-waveform.csv'), 'utf8'); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  const rows = csv?.trim().split('\r\n');
  check(rows?.length === 2001 && rows[1].startsWith('"CH1",0,') && rows[1001].startsWith('"CH2",0,') && Math.abs(Number(rows[1].split(',')[2]) - 1) < 1e-6 && Math.abs(Number(rows[1001].split(',')[2])) < 1e-6, 'multichannel CSV retains common origin, sample order and phase');
  await capture();
  const info = await evaluate("document.getElementById('document-info').textContent"); check(info.includes('24000 frames'), 'actual controls apply simulated PCM');
  await click('undo'); check(await evaluate("document.getElementById('document-info').textContent.includes('0 frames')"), 'undo clears recording');
  await click('redo'); check(await evaluate("document.getElementById('document-info').textContent.includes('24000 frames')"), 'redo restores recording');
  await click('private-save'); await wait("document.getElementById('status').textContent==='Private recording saved.' && document.getElementById('private-recordings').options.length===1", 'Private save did not complete');
  const id = await evaluate("document.getElementById('private-recordings').value"); check(/^[a-f0-9]{48}$/.test(id), 'private save creates an opaque recording');
  await close(); await open(); await click('private-refresh'); await wait("document.getElementById('private-recordings').options.length===1", 'Private list did not reopen');
  await click('private-open'); await wait("document.getElementById('status').textContent==='Opened a private recording.'", 'Private open failed');
  check(await evaluate("document.getElementById('document-info').textContent.includes('24000 frames')"), 'recording survives closing and reopening the protected browser');
  await click('prepare-playback'); await evaluate("document.getElementById('playback').muted=true"); await click('play'); await wait("document.getElementById('status').textContent==='Playing the recording in this window.'", 'Muted playback failed'); await click('pause');
  await click('export'); let bytes; const exported = path.join(downloads, 'nodevision-recording.wav');
  for (let i = 0; i < 200 && !bytes; i++) { try { bytes = await fs.readFile(exported); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  check(bytes?.toString('ascii', 0, 4) === 'RIFF' && bytes.readUInt32LE(24) === 48000 && bytes.readUInt32LE(40) === 48000 && bytes.subarray(44).some(value => value !== 0), 'export independently contains nonzero PCM with the expected format');
  await capture();
  await evaluate("window.__realFetch=window.fetch;window.__pauseSave=true;window.fetch=async (...args)=>{const result=await window.__realFetch(...args);if(window.__pauseSave && args[1]?.method==='PUT')await new Promise(resolve=>window.__releaseSave=resolve);return result}");
  await click('private-save'); await wait('!!window.__releaseSave', 'Delayed save did not reach the protected store');
  await click('undo'); await evaluate('window.__pauseSave=false;window.__releaseSave()');
  await wait("document.getElementById('status').textContent.includes('newer edits remain unsaved')", 'Later edit was lost when a save completed');
  check(await evaluate("document.getElementById('document-info').textContent.includes('edited')"), 'later edits remain dirty after an earlier asynchronous save');
  await click('redo');
  await capture(); const store = await createProtectedRecordingStore({ directory: storage }), current = await store.load(id);
  await store.save({ id, bytes: encodeWav({ sampleRate: 48000, channels: [Float32Array.of(.25)] }), expected: current.diskRevision });
  await click('private-save'); await wait("document.getElementById('status').textContent.includes('revision conflict')", 'Revision conflict was not reported');
  check(await evaluate("document.getElementById('document-info').textContent.includes('edited')"), 'conflict preserves the edited recording');
  await click('private-save-as'); await wait("document.getElementById('status').textContent==='Private recording saved.' && document.getElementById('private-recordings').options.length===2", 'Save-as recovery failed');
  check((await store.list()).length === 2, 'save-as recovers unsaved work after a conflict');
  console.log('NV_PROTECTED_RECORDING_UI ' + JSON.stringify({ packaged, checks, media: 'simulated only', playback: 'muted' }));
} finally { socket?.close(); await launch?.close().catch(() => {}); await fs.rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); }

// Nodevision/scripts/test-protected-recording-ui.mjs
// Exercise protected recorder controls against disposable filesystem storage in source or packaged mode.
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fork } from 'node:child_process';
import { buildInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/ReleaseBuilder.mjs';
import { createProtectedRecordingStore } from '../ApplicationSystem/Instrumentation/storage/ProtectedRecordingStore.mjs';
import { encodeWav } from '../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';

const packaged = process.env.NODEVISION_TEST_PACKAGED === '1', temp = await fs.mkdtemp('/tmp/nv-record-ui-');
const storage = path.join(temp, 'recordings'), downloads = path.join(temp, 'downloads');
let launch, socket, release;
try {
  await fs.mkdir(storage, { mode: 0o700 }); await fs.mkdir(downloads);
  let launchBrowser;
  if (packaged) {
    release = path.join(temp, 'release'); await buildInstrumentationRelease(release);
    ({ launchProtectedBrowser: launchBrowser } = await import(pathToFileURL(path.join(release, 'ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs'))));
  } else ({ launchProtectedBrowser: launchBrowser } = await import('../ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs'));
  let call, evaluate, wait, click, session;
  async function open() {
    launch = await launchBrowser({ prebuilt: packaged, fakeUsbTmcOsWorker: process.env.NODEVISION_TEST_FAKE_USB_OS_WORKER === '1', recordingDirectory: storage, profileRoot: temp, browserArguments: ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--remote-debugging-port=0', '--window-size=1200,1400'] });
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
    wait = async (expression, label) => { for (let i = 0; i < 300; i++) { if (await evaluate(expression).catch(() => false)) return; await new Promise(resolve => setTimeout(resolve, 50)); } throw Error(`${label}: ${await evaluate("document.getElementById('status')?.textContent + ' · scope: ' + document.getElementById('scope-status')?.textContent").catch(() => '')}`); };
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
  check(await evaluate("(()=>{const text=document.getElementById('devices').textContent;return text.includes('Virtual knob 1')&&text.includes('origin simulated')&&text.includes('acquisition.scalar')&&text.includes('authorization')})()"), 'device manager displays registered origins, channels, capabilities and authorization state');
  if (process.env.NODEVISION_TEST_FAKE_USB_OS_WORKER === '1') check(await evaluate("document.querySelector('meta[name=\"nodevision-fake-usbtmc-os-worker\"]')?.content==='enabled'"), 'packaged fake scope uses the enabled OS descriptor worker bridge');
  await click('virtual-connect'); await wait("document.getElementById('virtual-review').open", 'Virtual connection review did not open');
  check(await evaluate("document.getElementById('virtual-review-details').textContent.includes('Subscribe to knob-1') && document.getElementById('virtual-review-details').textContent.includes('lamp-1')"), 'virtual review identifies both capability endpoints');
  await evaluate("document.getElementById('virtual-approve').click()");
  check(await evaluate("document.getElementById('virtual-review').open"), 'synthetic virtual approval is refused');
  await click('virtual-approve'); await wait("document.getElementById('virtual-control-status').textContent.includes('active')", 'Virtual connection was not approved');
  check(await evaluate("(()=>{const text=document.getElementById('virtual-connections').textContent;return text.includes('knob-1')&&text.includes('lamp-1')&&text.includes('permission granted')&&text.includes('owned by Virtual controls')})()"), 'connection list identifies endpoints, authorization and owning session');
  await evaluate("document.getElementById('virtual-knob').focus()");
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 }, session);
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 }, session);
  check(await evaluate("document.getElementById('virtual-knob-value').textContent==='1 %' && document.getElementById('virtual-lamp-value').textContent.includes('1%')"), 'keyboard knob input changes authorized lamp brightness');
  await click('virtual-knob');
  check(await evaluate("(()=>{const v=Number(document.getElementById('virtual-knob').getAttribute('aria-valuenow'));return v>1 && document.getElementById('virtual-lamp-value').textContent.startsWith(v+'%')})()"), 'pointer input changes the rotary knob and connected lamp');
  await click('virtual-revoke'); check(await evaluate("document.getElementById('virtual-lamp-value').textContent.includes('0% brightness · safe off')"), 'revocation returns the lamp to its safe off state');
  check(await evaluate("document.getElementById('virtual-connections').textContent==='None.'"), 'disconnected virtual routes disappear from the connection list');
  await click('virtual-connect'); await click('virtual-approve'); await wait("document.getElementById('virtual-control-status').textContent.includes('active')", 'Virtual connection did not reauthorize');
  await click('virtual-dispose-knob'); check(await evaluate("document.getElementById('virtual-lamp-value').textContent.includes('safe off') && document.getElementById('virtual-knob-select').options.length===1"), 'disposing a knob closes its connection and makes the lamp safe');
  await click('virtual-connect'); await wait("document.getElementById('virtual-review').open", 'Remaining knob could not review the released lamp');
  await click('virtual-approve'); await wait("document.getElementById('virtual-control-status').textContent.includes('active')", 'Remaining knob could not reconnect the released lamp');
  check(true, 'a released lamp can be connected to another knob'); await click('virtual-revoke');
  await evaluate("document.getElementById('virtual-lamp-select').value='lamp-2';document.getElementById('virtual-lamp-select').dispatchEvent(new Event('change'))");
  await click('virtual-connect'); await click('virtual-approve'); await wait("document.getElementById('virtual-control-status').textContent.includes('active')", 'Second independent connection did not start');
  await evaluate("document.getElementById('virtual-knob').focus()");
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 }, session);
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 }, session);
  check(await evaluate("document.getElementById('virtual-lamp-value').textContent.includes('1%')"), 'second independent knob and lamp operate through their own reviewed connection');
  await click('virtual-dispose-lamp'); check(await evaluate("document.getElementById('virtual-lamp-select').options.length===1 && document.getElementById('virtual-lamp-value').textContent.includes('safe off')"), 'disposing a lamp closes its connection and leaves the remaining lamp off');
  await click('generator-configure'); await wait("document.getElementById('generator-review').open", 'Generator configuration review did not open'); await click('generator-approve');
  await evaluate("document.getElementById('virtual-target').value='generator'");
  await click('virtual-connect'); await wait("document.getElementById('virtual-review').open", 'Generator route review did not open');
  check(await evaluate("document.getElementById('virtual-review-details').textContent.includes('0–100% becomes 0–10 V')"), 'generator amplitude route reviews its explicit unit conversion');
  await click('virtual-approve'); await wait("document.getElementById('virtual-control-status').textContent.includes('active')", 'Generator amplitude route was not approved');
  await click('generator-enable'); await wait("document.getElementById('generator-review').open", 'Generator output review did not open'); await click('generator-approve');
  await evaluate("document.getElementById('virtual-knob').focus()");
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 }, session);
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 }, session);
  await wait("document.getElementById('generator-actual').textContent.includes('0.2 V')", 'Knob did not update generator amplitude');
  await wait("document.getElementById('generator-state').textContent.includes('enabled')", 'Generator did not remain enabled');
  check(true, 'authorized knob changes actual simulated generator amplitude with explicit conversion');
  await click('virtual-revoke'); await wait("document.getElementById('generator-state').textContent.includes('disabled')", 'Generator route revocation did not disable output');
  check(true, 'revoking the generator route disables its output');
  await evaluate("document.getElementById('scope-instrument').value='mock';document.getElementById('scope-channel').value='both'");
  await click('scope-start'); await wait("document.getElementById('scope-review').open", 'Synchronized scope review did not open');
  check(await evaluate("document.getElementById('scope-review-details').textContent.includes('CH1 + CH2 (shared clock)')"), 'scope review names both synchronized channels');
  await click('scope-approve'); await wait("document.getElementById('scope-status').textContent.includes('Acquisition completed')", 'Synchronized scope acquisition failed');
  check(await evaluate("document.getElementById('scope-view').textContent.includes('CH1 + CH2') && document.getElementById('scope-info').textContent.includes('90°')"), 'scope renders two shared-clock phase-related traces');
  check(await evaluate("document.getElementById('scope-calibration').textContent.includes('CH1 gain 2 V, offset 1 V') && document.getElementById('scope-calibration').textContent.includes('CH2 gain 1 V, offset -1 V')"), 'scope reports independent synthetic channel calibrations');
  await evaluate("document.getElementById('scope-measure-channel').value='1';document.getElementById('scope-measure-channel').dispatchEvent(new Event('change'))");
  check(await evaluate("document.getElementById('scope-measurements').textContent.includes('CH2 · Min -2.0000 V') && document.getElementById('scope-view').textContent.includes('CH1 + CH2')"), 'measurements can select CH2 while both traces remain visible');
  await click('scope-export'); let csv;
  for (let i = 0; i < 200 && !csv; i++) { try { csv = await fs.readFile(path.join(downloads, 'nodevision-waveform.csv'), 'utf8'); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  const rows = csv?.trim().split('\r\n');
  check(rows?.length === 2001 && rows[1].startsWith('"CH1",0,') && rows[1001].startsWith('"CH2",0,') && Math.abs(Number(rows[1].split(',')[2]) - 1) < 1e-6 && Math.abs(Number(rows[1001].split(',')[2])) < 1e-6, 'multichannel CSV retains common origin, sample order and phase');
  await evaluate("document.getElementById('scope-ch2-gain').value='0.5';document.getElementById('scope-ch2-offset').value='0.5'");
  await click('scope-start'); await wait("document.getElementById('scope-review').open", 'Calibration review did not open');
  check(await evaluate("document.getElementById('scope-review-details').textContent.includes('CH2 gain 0.5 V, offset 0.5 V')"), 'scope review shows the selected per-channel calibration');
  await click('scope-approve'); await wait("document.getElementById('scope-status').textContent.includes('Acquisition completed')", 'Recalibrated acquisition failed');
  await evaluate("document.getElementById('scope-measure-channel').value='1';document.getElementById('scope-measure-channel').dispatchEvent(new Event('change'))");
  check(await evaluate("document.getElementById('scope-measurements').textContent.includes('CH2 · Min 0.0000 V') && document.getElementById('scope-calibration').textContent.includes('CH2 gain 0.5 V, offset 0.5 V')"), 'CH2 synthetic calibration changes its acquired values');
  await evaluate("document.getElementById('scope-measure-channel').value='0';document.getElementById('scope-measure-channel').dispatchEvent(new Event('change'))");
  check(await evaluate("document.getElementById('scope-measurements').textContent.includes('CH1 · Min -1.0000 V')"), 'changing CH2 calibration leaves CH1 unchanged');
  await evaluate("document.getElementById('scope-ch2-gain').value='1';document.getElementById('scope-ch2-offset').value='-1'");
  await fs.unlink(path.join(downloads, 'nodevision-waveform.csv'));
  await evaluate("document.getElementById('scope-trigger').value='rising';document.getElementById('scope-threshold').value='1';document.getElementById('scope-pretrigger').value='25'");
  await click('scope-start'); await wait("document.getElementById('scope-review').open", 'Shared trigger review did not open');
  check(await evaluate("document.getElementById('scope-review-details').textContent.includes('rising trigger on CH1')"), 'scope review identifies the shared edge trigger');
  await click('scope-approve'); await wait("document.getElementById('scope-status').textContent.includes('Acquisition completed')", 'Shared trigger acquisition failed');
  await click('scope-export'); let edgeCsv;
  for (let i = 0; i < 200 && !edgeCsv; i++) { try { edgeCsv = await fs.readFile(path.join(downloads, 'nodevision-waveform.csv'), 'utf8'); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  const edgeRows = edgeCsv?.trim().split('\r\n'), firstTimes = [edgeRows?.[1], edgeRows?.[1001]].map(row => Number(row?.split(',')[1]));
  check(edgeRows?.length === 2001 && firstTimes[0] < 0 && firstTimes[0] === firstTimes[1], 'shared edge trigger exports both channels with the same negative origin');
  await evaluate("document.getElementById('scope-trigger').value='immediate'");
  await evaluate("document.getElementById('scope-instrument').value='tek-fake';document.getElementById('scope-channel').value='ch1'");
  await click('scope-start'); await wait("document.getElementById('scope-review').open", 'Fake USBTMC scope review did not open');
  await click('scope-approve'); await wait("document.getElementById('scope-status').textContent.includes('Acquisition completed')", 'Fake USBTMC scope acquisition failed');
  check(await evaluate("document.getElementById('scope-info').textContent.includes('fake Tek preamble calibration') && document.getElementById('scope-measurements').textContent.includes('Vpp')"), process.env.NODEVISION_TEST_FAKE_USB_OS_WORKER === '1' ? 'protected scope renders and measures fake replies through the descriptor worker' : 'protected scope renders and measures the fake opener and Tek reader waveform');
  await click('scope-analyze-spectrum'); check(await evaluate("document.getElementById('scope-spectrum-info').textContent.includes('Hz')"), 'fake Tek waveform supports spectrum analysis');
  if (process.env.NODEVISION_TEST_FAKE_USB_OS_WORKER === '1') {
    await evaluate("window.__fakeWorkerFetch=window.fetch;window.__stallNext=true;window.fetch=async(url,options)=>{if(window.__stallNext&&String(url).endsWith('/fake-usbtmc/open')){window.__stallNext=false;options={...options,body:JSON.stringify({...JSON.parse(options.body),stallFirstQuery:true})};const result=await window.__fakeWorkerFetch(url,options);window.__fakeWorkerToken=(await result.clone().json()).token;return result}return window.__fakeWorkerFetch(url,options)}");
    await click('scope-start'); await click('scope-approve');
    await wait("window.__fakeWorkerToken ? window.__fakeWorkerFetch(new URL('fake-usbtmc/'+window.__fakeWorkerToken+'/state',location.href),{method:'POST'}).then(r=>r.ok?r.json():{}).then(value=>value.stalled===true) : false", 'OS worker did not block on the simulated socket');
    await click('scope-revoke'); await wait("document.getElementById('scope-status').textContent.includes('revoked')", 'Fake worker revocation did not complete');
    await evaluate('window.fetch=window.__fakeWorkerFetch');
    await click('scope-start'); await click('scope-approve'); await wait("document.getElementById('scope-status').textContent.includes('Acquisition completed')", 'Fake worker did not reopen after revocation');
    check(true, 'revoking a blocked fake-worker acquisition closes it and permits a later acquisition');
  }
  await capture();
  const info = await evaluate("document.getElementById('document-info').textContent"); check(info.includes('24000 frames'), 'actual controls apply simulated PCM');
  await click('undo'); check(await evaluate("document.getElementById('document-info').textContent.includes('0 frames')"), 'undo clears recording');
  await click('redo'); check(await evaluate("document.getElementById('document-info').textContent.includes('24000 frames')"), 'redo restores recording');
  await evaluate('window.confirm=()=>false'); await click('new');
  check(await evaluate("document.getElementById('document-info').textContent.includes('24000 frames')"), 'declining New preserves the unsaved recording');
  await evaluate('window.confirm=()=>true');
  await fs.mkdir(path.join(storage, '.write-lock'));
  await click('private-save'); await wait("document.getElementById('status').textContent.includes('storage is busy')", 'Busy private store was not reported');
  check(await evaluate("document.getElementById('document-info').textContent.includes('24000 frames')"), 'a busy private store preserves the edited recording');
  await fs.rm(path.join(storage, '.write-lock'), { recursive: true });
  await click('private-save'); await wait("document.getElementById('status').textContent==='Private recording saved.' && document.getElementById('private-recordings').options.length===1", 'Private save did not complete');
  const id = await evaluate("document.getElementById('private-recordings').value"); check(/^[a-f0-9]{48}$/.test(id), 'private save creates an opaque recording');
  await click('new'); check(await evaluate("document.getElementById('document-info').textContent.includes('0 frames')"), 'New creates an empty recording');
  await click('private-open'); await wait("document.getElementById('status').textContent==='Opened a private recording.'", 'Saved recording did not reopen after New');
  check(await evaluate("document.getElementById('document-info').textContent.includes('24000 frames')"), 'New leaves the saved private recording available to reopen');
  await close(); await open(); await click('private-refresh'); await wait("document.getElementById('private-recordings').options.length===1", 'Private list did not reopen');
  await click('private-open'); await wait("document.getElementById('status').textContent==='Opened a private recording.'", 'Private open failed');
  check(await evaluate("document.getElementById('document-info').textContent.includes('24000 frames')"), 'recording survives closing and reopening the protected browser');
  const initialStore = await createProtectedRecordingStore({ directory: storage }), initialRevision = (await initialStore.load(id)).diskRevision;
  const crashArgs = [storage, id, initialRevision, 'head-written'];
  if (packaged) crashArgs.push(path.join(release, 'ApplicationSystem/Instrumentation/storage/ProtectedRecordingStore.bundle.mjs'));
  const crashed = fork(new URL('../ApplicationSystem/Instrumentation/storage/RecordingCrashFixture.mjs', import.meta.url), crashArgs, { stdio: ['ignore', 'ignore', 'ignore', 'ipc'] });
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(Error('Crash fixture timed out.')), 10000);
      crashed.once('message', value => { clearTimeout(timeout); value.stage === 'head-written' ? resolve() : reject(Error('Crash fixture failed.')); });
      crashed.once('exit', () => { clearTimeout(timeout); reject(Error('Crash fixture exited early.')); });
    });
  } finally { if (crashed.exitCode === null && crashed.signalCode === null) { const closed = new Promise(resolve => crashed.once('close', resolve)); crashed.kill('SIGKILL'); await closed; } }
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
  check(!(await fs.readdir(storage)).some(name => name === '.write-lock' || /^\.(?:head|revision)-/.test(name)), 'packaged recording saves after a writer crash and removes interrupted temporary files');
  await click('redo');
  await capture(); const store = await createProtectedRecordingStore({ directory: storage }), current = await store.load(id);
  await store.save({ id, bytes: encodeWav({ sampleRate: 48000, channels: [Float32Array.of(.25)] }), expected: current.diskRevision });
  await click('private-save'); await wait("document.getElementById('status').textContent.includes('revision conflict')", 'Revision conflict was not reported');
  check(await evaluate("document.getElementById('document-info').textContent.includes('edited')"), 'conflict preserves the edited recording');
  await click('private-save-as'); await wait("document.getElementById('status').textContent==='Private recording saved.' && document.getElementById('private-recordings').options.length===2", 'Save-as recovery failed');
  check((await store.list()).length === 2, 'save-as recovers unsaved work after a conflict');
  await evaluate(`document.getElementById('private-recordings').value=${JSON.stringify(id)};window.confirm=()=>false`);
  const beforePrune = await store.revisions(id); check(beforePrune.entries.length > 0, 'older recording revisions remain available before explicit cleanup');
  await click('private-prune'); await wait("document.getElementById('status').textContent==='Revision cleanup cancelled.'", 'Declined revision cleanup was not preserved');
  check((await store.revisions(id)).entries.length === beforePrune.entries.length, 'declining revision cleanup keeps old revisions');
  await evaluate('window.confirm=()=>true'); await click('private-prune');
  await wait("document.getElementById('status').textContent.includes('current saved revision was kept')", 'Confirmed revision cleanup did not finish');
  check((await store.revisions(id)).entries.length === 0 && (await store.load(id)).diskRevision === beforePrune.current, 'confirmed revision cleanup preserves the current recording');
  if (process.env.NODEVISION_TEST_FAKE_USB_OS_WORKER === '1') {
    await evaluate("document.getElementById('scope-instrument').value='tek-fake';document.getElementById('scope-channel').value='ch1';window.__fakeWorkerFetch=window.fetch;window.__stallNext=true;window.fetch=async(url,options)=>{if(window.__stallNext&&String(url).endsWith('/fake-usbtmc/open')){window.__stallNext=false;options={...options,body:JSON.stringify({...JSON.parse(options.body),stallFirstQuery:true})};const result=await window.__fakeWorkerFetch(url,options);window.__fakeWorkerToken=(await result.clone().json()).token;return result}if(String(url).includes('/fake-usbtmc/')&&options?.method==='DELETE')throw Error('Injected cleanup failure');return window.__fakeWorkerFetch(url,options)}");
    await click('scope-start'); await click('scope-approve');
    await wait("window.__fakeWorkerToken ? window.__fakeWorkerFetch(new URL('fake-usbtmc/'+window.__fakeWorkerToken+'/state',location.href),{method:'POST'}).then(r=>r.ok?r.json():{}).then(value=>value.stalled===true) : false", 'Cleanup-fault worker did not block');
    await click('scope-revoke'); await wait("document.getElementById('scope-status').textContent.includes('cleanup is unconfirmed')", 'Scope did not report failed cleanup');
    await click('scope-start');
    check(await evaluate("!document.getElementById('scope-review').open && document.getElementById('scope-status').textContent.includes('cleanup is unconfirmed')"), 'unconfirmed worker cleanup prevents another acquisition');
    await close();
    await open();
    await evaluate("document.getElementById('scope-instrument').value='tek-fake';window.__realOpenFetch=window.fetch;window.fetch=(url,options)=>String(url).endsWith('/fake-usbtmc/open')?new Promise((resolve,reject)=>{window.__openingFakeWorker=true;options.signal.addEventListener('abort',()=>reject(new DOMException('Cancelled','AbortError')),{once:true})}):window.__realOpenFetch(url,options)");
    await click('scope-start'); await click('scope-approve'); await wait('window.__openingFakeWorker===true', 'Fake worker startup did not block');
    await click('scope-revoke'); await wait("document.getElementById('scope-status').textContent.includes('cleanup is unconfirmed')", 'Cancelled worker startup was not reported as uncertain');
    await click('scope-start');
    check(await evaluate("!document.getElementById('scope-review').open && document.getElementById('scope-status').textContent.includes('cleanup is unconfirmed')"), 'uncertain worker startup prevents another acquisition');
    await close();
  }
  console.log('NV_PROTECTED_RECORDING_UI ' + JSON.stringify({ packaged, checks, media: 'simulated only', playback: 'muted' }));
} finally { socket?.close(); await launch?.close().catch(() => {}); await fs.rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); }

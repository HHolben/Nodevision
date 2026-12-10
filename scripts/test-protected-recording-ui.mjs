// Nodevision/scripts/test-protected-recording-ui.mjs
// Exercise protected recorder controls against disposable filesystem storage in source or packaged mode.
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fork } from 'node:child_process';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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
  await evaluate("document.getElementById('device-select').value='scope-capture'"); await click('record');
  check(await evaluate("document.getElementById('status').textContent.includes('acquire a waveform first') && document.getElementById('document-info').textContent.includes('0 frames')"), 'scope source requires a completed acquisition');
  await click('discover'); await wait("document.getElementById('status').textContent.startsWith('Discovery:')", 'Device refresh did not finish');
  check(await evaluate("[...document.getElementById('device-select').options].some(option=>option.value==='scope-capture')"), 'device refresh retains the scope recording source');
  await evaluate("document.getElementById('device-select').value='simulation'");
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
  await click('scope-export-record'); const sharedRecordPath = path.join(downloads, 'nodevision-scope-acquisition.json'); let sharedRecord;
  for (let i = 0; i < 200 && !sharedRecord; i++) { try { sharedRecord = JSON.parse(await fs.readFile(sharedRecordPath, 'utf8')); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  check(sharedRecord?.synchronization === 'shared-acquisition' && sharedRecord.channels.length === 2, 'exported simulated scope record identifies its shared acquisition'); await fs.unlink(sharedRecordPath);
  await evaluate("document.getElementById('new-channels').value='2';document.getElementById('new-rate').value='10000'"); await click('new');
  await evaluate("document.getElementById('device-select').value='scope-capture';document.getElementById('destination-channel').value='2'"); await click('record');
  check(await evaluate("document.getElementById('status').textContent.includes('destination channels do not fit') && document.getElementById('document-info').textContent.includes('0 frames')"), 'scope channel mapping refuses a destination that cannot fit both channels');
  await evaluate("document.getElementById('destination-channel').value='1'"); await click('record');
  await wait("document.getElementById('status').textContent.startsWith('review:')", 'Two-channel scope capture did not stage'); await click('apply');
  check(await evaluate("document.getElementById('document-info').textContent.includes('2 channel(s), 10000 Hz, 1000 frames')"), 'scope source records both synchronized channels at their preserved rate');
  await click('export'); const stereoScopePath = path.join(downloads, 'nodevision-recording.wav'); let stereoScope;
  for (let i = 0; i < 200 && stereoScope?.length !== 4044; i++) { try { stereoScope = await fs.readFile(stereoScopePath); } catch {} if (stereoScope?.length !== 4044) await new Promise(resolve => setTimeout(resolve, 25)); }
  const stereoScopeDecode = spawnSync('python3', ['-c', "import sys,wave,struct; w=wave.open(sys.argv[1],'rb'); x=struct.unpack('<2000h',w.readframes(1000)); assert w.getnchannels()==2 and w.getframerate()==10000; assert abs(x[0]-round(.2*32768))<=1 and abs(x[1])<=1; assert abs(x[50]-round(.6*32768))<=1 and abs(x[51]-round(-.2*32768))<=1", stereoScopePath]);
  check(stereoScope && stereoScopeDecode.status === 0, `independent decoder confirms synchronized scope channel ordering and calibration: ${stereoScopeDecode.stderr}`);
  await fs.unlink(stereoScopePath); await click('waveform');
  const clickedCaret = await evaluate("Number(document.getElementById('caret-frame').value)");
  check(clickedCaret >= 498 && clickedCaret <= 502, `clicking the waveform selects its center caret frame: ${clickedCaret}`);
  await evaluate("document.getElementById('placement').value='overwrite';document.getElementById('caret-frame').value='250';document.getElementById('caret-frame').dispatchEvent(new Event('change'))");
  await click('record'); await wait("document.getElementById('status').textContent.startsWith('review:')", 'Scope overwrite did not stage');
  await evaluate("document.getElementById('caret-frame').value='20';document.getElementById('caret-frame').dispatchEvent(new Event('change'))");
  check(await evaluate("document.getElementById('caret-frame').value==='250' && document.getElementById('status').textContent.includes('Finish or discard')"), 'caret cannot change while a recording is staged');
  await click('apply'); check(await evaluate("document.getElementById('document-info').textContent.includes('1250 frames') && document.getElementById('caret-frame').value==='1250'"), 'scope overwrite starts at the selected frame and advances the caret');
  await click('scope-wav-manifest'); await click('export');
  const overwriteManifestPath = path.join(downloads, 'nodevision-scope-wav-manifest.json'); let overwritten, overwriteManifest;
  for (let i = 0; i < 200 && (overwritten?.length !== 5044 || !overwriteManifest); i++) { try { overwritten = await fs.readFile(stereoScopePath); overwriteManifest = JSON.parse(await fs.readFile(overwriteManifestPath, 'utf8')); } catch {} if (overwritten?.length !== 5044 || !overwriteManifest) await new Promise(resolve => setTimeout(resolve, 25)); }
  check(overwritten && overwritten.subarray(44, 44 + 250 * 4).equals(stereoScope.subarray(44, 44 + 250 * 4)) && overwriteManifest.startFrame === 250 && overwriteManifest.endFrame === 1250 && overwriteManifest.wavSha256 === createHash('sha256').update(overwritten).digest('hex'), `scope overwrite preserves preceding interleaved samples and records exact placement in its manifest: ${JSON.stringify({ length: overwritten?.length, originalLength: stereoScope?.length, prefix: overwritten?.subarray(44, 1044).equals(stereoScope.subarray(44, 1044)), start: overwriteManifest?.startFrame, end: overwriteManifest?.endFrame, manifestHash: overwriteManifest?.wavSha256, actualHash: overwritten && createHash('sha256').update(overwritten).digest('hex') })}`);
  check(overwriteManifest.synchronization === 'source-declared shared acquisition', 'scope conversion manifest identifies source-declared synchronization');
  check(overwriteManifest.priorScopeEdits?.length === 1 && overwriteManifest.priorScopeEdits[0].acquisitionId === overwriteManifest.acquisitionId && overwriteManifest.priorScopeEdits[0].startFrame === 0 && overwriteManifest.priorScopeEdits[0].endFrame === 1000 && overwriteManifest.priorScopeEditsNote.includes('later edits may overwrite'), 'scope manifest records the known preceding edit with explicit history limitations');
  await fs.unlink(stereoScopePath); await fs.unlink(overwriteManifestPath); await click('undo'); await click('scope-wav-manifest');
  let restoredManifest; for (let i = 0; i < 200 && !restoredManifest; i++) { try { restoredManifest = JSON.parse(await fs.readFile(overwriteManifestPath, 'utf8')); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  check(restoredManifest?.startFrame === 0 && restoredManifest.endFrame === 1000 && restoredManifest.wavSha256 === createHash('sha256').update(stereoScope).digest('hex'), 'undo restores the manifest for the previous scope revision and its exact WAV bytes');
  await fs.unlink(overwriteManifestPath); await click('redo'); await click('scope-wav-manifest');
  let redoneManifest; for (let i = 0; i < 200 && !redoneManifest; i++) { try { redoneManifest = JSON.parse(await fs.readFile(overwriteManifestPath, 'utf8')); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  check(redoneManifest?.startFrame === 250 && redoneManifest.wavSha256 === createHash('sha256').update(overwritten).digest('hex'), 'redo restores the matching manifest for the later scope revision');
  await fs.unlink(overwriteManifestPath); await click('undo');
  await evaluate("document.getElementById('caret-frame').value='250';document.getElementById('caret-frame').dispatchEvent(new Event('change'))"); await click('scope-wav-apply'); await click('export');
  let directlyOverwritten; for (let i = 0; i < 200 && directlyOverwritten?.length !== 5044; i++) { try { directlyOverwritten = await fs.readFile(stereoScopePath); } catch {} if (directlyOverwritten?.length !== 5044) await new Promise(resolve => setTimeout(resolve, 25)); }
  check(directlyOverwritten?.equals(overwritten), 'direct scope Apply uses the same selected overwrite caret as the staged path');
  await fs.unlink(stereoScopePath); await click('undo'); await evaluate("document.getElementById('placement').value='append';document.getElementById('device-select').value='simulation';document.getElementById('new-channels').value='1';document.getElementById('new-rate').value='48000'"); await click('new');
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
  await evaluate("document.getElementById('scope-trigger').value='immediate';document.getElementById('scope-channel').value='ch1';document.getElementById('scope-rate').value='1002';document.getElementById('new-rate').value='1002'");
  await click('new'); await click('scope-start'); await click('scope-approve'); await wait("document.getElementById('scope-status').textContent.includes('Acquisition completed')", 'Matching-rate scope acquisition failed');
  await evaluate("document.getElementById('device-select').value='scope-capture'"); await click('record'); await wait("document.getElementById('status').textContent.startsWith('review:')", 'Matching-rate capture did not stage'); await click('apply');
  check(await evaluate("document.getElementById('document-info').textContent.includes('1002 Hz, 1000 frames')"), 'scope preserves a matching integer rate despite reciprocal rounding');
  await click('scope-wav-manifest'); const matchingManifestPath = path.join(downloads, 'nodevision-scope-wav-manifest.json'); let matchingManifest;
  for (let i = 0; i < 200 && !matchingManifest; i++) { try { matchingManifest = JSON.parse(await fs.readFile(matchingManifestPath, 'utf8')); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  check(matchingManifest?.resampling === 'none' && matchingManifest.sourceSampleInterval === 1 / 1002, 'matching-rate manifest preserves the source interval and reports no resampling');
  await fs.unlink(matchingManifestPath); await click('undo'); await evaluate("document.getElementById('device-select').value='simulation';document.getElementById('scope-rate').value='10000';document.getElementById('new-rate').value='48000'"); await click('new');
  await evaluate("document.getElementById('scope-rate').value='1000';document.getElementById('scope-length').value='300';document.getElementById('new-rate').value='1595';document.getElementById('scope-wav-rate').value='resample'"); await click('new');
  await click('scope-start'); await click('scope-approve'); await wait("document.getElementById('scope-status').textContent.includes('Acquisition completed')", 'Half-frame scope acquisition failed');
  await evaluate("document.getElementById('device-select').value='scope-capture'"); await click('record'); await wait("document.getElementById('status').textContent.startsWith('review:')", 'Half-frame scope conversion did not stage'); await click('apply');
  check(await evaluate("document.getElementById('document-info').textContent.includes('1595 Hz, 479 frames')"), 'scope conversion rounds an exact half-frame to 479 output frames');
  await click('scope-wav-manifest'); await click('export'); const halfFrameManifestPath = path.join(downloads, 'nodevision-scope-wav-manifest.json'), halfFrameWavPath = path.join(downloads, 'nodevision-recording.wav'); let halfFrameManifest, halfFrameWav;
  for (let i = 0; i < 200 && (!halfFrameManifest || halfFrameWav?.length !== 1002); i++) { try { halfFrameManifest = JSON.parse(await fs.readFile(halfFrameManifestPath, 'utf8')); halfFrameWav = await fs.readFile(halfFrameWavPath); } catch {} if (!halfFrameManifest || halfFrameWav?.length !== 1002) await new Promise(resolve => setTimeout(resolve, 25)); }
  const halfDecode = spawnSync('python3', ['-c', "import sys,wave; w=wave.open(sys.argv[1],'rb'); assert w.getnchannels()==1 and w.getframerate()==1595 and w.getnframes()==479", halfFrameWavPath]);
  check(halfFrameManifest?.sourceFrames === 300 && halfFrameManifest.destinationFrames === 479 && halfFrameManifest.endFrame === 479 && halfFrameManifest.wavSha256 === createHash('sha256').update(halfFrameWav).digest('hex') && halfDecode.status === 0, 'independent WAV decode confirms the half-frame manifest count and hash');
  await fs.unlink(halfFrameManifestPath); await fs.unlink(halfFrameWavPath); await click('undo'); await evaluate("document.getElementById('device-select').value='simulation';document.getElementById('scope-length').value='1000'");
  await evaluate("document.getElementById('scope-rate').value='48000';document.getElementById('new-rate').value='1000'"); await click('new');
  await click('scope-start'); await click('scope-approve'); await wait("document.getElementById('scope-status').textContent.includes('Acquisition completed')", 'High-ratio scope acquisition failed');
  await evaluate("document.getElementById('device-select').value='scope-capture';document.getElementById('scope-wav-rate').value='resample'"); await click('record');
  check(await evaluate("document.getElementById('status').textContent.includes('export the calibrated acquisition record') && document.getElementById('document-info').textContent.includes('0 frames')"), 'unsupported scope rate ratio recommends the calibrated acquisition record without editing');
  await evaluate("document.getElementById('device-select').value='simulation';document.getElementById('scope-rate').value='10000';document.getElementById('new-rate').value='48000';document.getElementById('scope-wav-rate').value='preserve'"); await click('new');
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
  await evaluate("document.getElementById('new-channels').value='2';document.getElementById('new-rate').value='10000'"); await click('new');
  await evaluate("document.getElementById('device-select').value='scope-capture';document.getElementById('destination-channel').value='2'");
  await click('record'); await wait("document.getElementById('status').textContent.startsWith('review:')", 'Mapped scope capture did not stage');
  check(await evaluate("document.getElementById('session-info').textContent.includes('first WAV channel 2')"), 'staged scope review identifies the selected destination channel'); await click('apply');
  await click('scope-wav-manifest'); await click('export');
  const mappedWavPath = path.join(downloads, 'nodevision-recording.wav'), mappedManifestPath = path.join(downloads, 'nodevision-scope-wav-manifest.json'); let mappedWav, mappedManifest;
  for (let i = 0; i < 200 && (!mappedWav || !mappedManifest); i++) { try { mappedWav = await fs.readFile(mappedWavPath); mappedManifest = JSON.parse(await fs.readFile(mappedManifestPath, 'utf8')); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  const mappedDecode = spawnSync('python3', ['-c', "import sys,wave,struct; w=wave.open(sys.argv[1],'rb'); x=struct.unpack('<2000h',w.readframes(1000)); assert w.getnchannels()==2 and all(v==0 for v in x[::2]) and max(abs(v) for v in x[1::2])>6000", mappedWavPath]);
  check(mappedWav && mappedDecode.status === 0 && mappedManifest.channelMapping[0].destination === 1, 'single-channel scope capture maps to WAV channel two without changing channel one');
  check(await evaluate("(()=>{const c=document.getElementById('waveform'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let hits=0;for(let y=80;y<c.height;y++)if(Math.abs(y-c.height*.75)>2)for(let x=50;x<c.width;x++){const i=(y*c.width+x)*4;if(d[i]<80&&d[i+1]<160&&d[i+2]>100&&d[i+3]>0)hits++}return c.getAttribute('aria-label').includes('2 channels')&&c.getBoundingClientRect().height>=c.height&&hits>100})()"), 'the committed waveform displays the mapped second channel in its own lane');
  await fs.unlink(mappedWavPath); await fs.unlink(mappedManifestPath); await click('undo');
  await evaluate("document.getElementById('new-channels').value='1';document.getElementById('new-rate').value='48000';document.getElementById('destination-channel').value='1'"); await click('new');
  await evaluate("document.getElementById('device-select').value='scope-capture';document.getElementById('device-select').dispatchEvent(new Event('change'));document.getElementById('scope-wav-rate').value='resample'");
  await evaluate("document.getElementById('record').click()");
  check(await evaluate("document.getElementById('status').textContent.includes('direct user action')"), 'synthetic Record cannot stage the reviewed scope capture');
  await click('record'); await wait("document.getElementById('status').textContent.startsWith('review:')", 'Scope recording was not staged');
  check(await evaluate("document.getElementById('document-info').textContent.includes('0 frames') && ['Reviewed simulated scope capture', 'Tek DPO2004B fake transport', 'CH1', '10000 Hz', '· V'].every(value => document.getElementById('session-info').textContent.includes(value))"), 'Record stages the reviewed scope capture with source, channel, units and observed rate without changing the WAV');
  await click('prepare-playback'); await evaluate("document.getElementById('playback').muted=true"); await click('play');
  await wait("document.getElementById('status').textContent==='Playing the staged segment in this window.'", 'Staged scope playback did not start');
  check(await evaluate("document.getElementById('document-info').textContent.includes('0 frames')"), 'staged scope segment plays muted without applying the WAV edit');
  await click('pause');
  await click('discard'); check(await evaluate("document.getElementById('document-info').textContent.includes('0 frames') && !document.getElementById('playback').getAttribute('src')"), 'discard leaves the scope recording unapplied and releases staged playback');
  await click('record'); await wait("document.getElementById('status').textContent.startsWith('review:')", 'Scope recording could not be staged again'); await click('apply');
  check(await evaluate("document.getElementById('document-info').textContent.includes('4800 frames') && document.getElementById('scope-wav-info').textContent.includes('48000 Hz')"), 'Apply commits the staged scope capture with conversion metadata');
  await click('scope-wav-manifest'); await click('export');
  const stagedManifestPath = path.join(downloads, 'nodevision-scope-wav-manifest.json'), stagedWavPath = path.join(downloads, 'nodevision-recording.wav');
  let stagedManifest, stagedWav;
  for (let i = 0; i < 200 && (!stagedManifest || !stagedWav); i++) { try { stagedManifest = JSON.parse(await fs.readFile(stagedManifestPath, 'utf8')); stagedWav = await fs.readFile(stagedWavPath); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  check(stagedManifest?.wavSha256 === createHash('sha256').update(stagedWav).digest('hex') && stagedManifest.destinationFrames === 4800 && stagedManifest.unitsPerFullScale === 5, 'staged scope edit exports its calibration manifest bound to exact WAV bytes');
  await fs.unlink(stagedManifestPath); await fs.unlink(stagedWavPath);
  await click('undo'); check(await evaluate("document.getElementById('document-info').textContent.includes('0 frames')"), 'staged scope recording is one undoable edit');
  await click('record'); await wait("document.getElementById('status').textContent.startsWith('review:')", 'Scope recording could not be staged for stale-capture check');
  await click('prepare-playback'); await evaluate("document.getElementById('playback').muted=true"); await click('play'); await wait("document.getElementById('status').textContent==='Playing the staged segment in this window.'", 'Stale-capture playback did not start');
  await click('scope-start'); check(await evaluate("!document.getElementById('playback').getAttribute('src') && document.getElementById('playback').paused"), 'starting a new scope capture stops playback of the invalidated staged segment');
  await click('scope-deny'); await click('apply');
  check(await evaluate("document.getElementById('status').textContent.includes('acquire a waveform first') && document.getElementById('document-info').textContent.includes('0 frames')"), 'a later scope acquisition invalidates a previously staged capture');
  await click('discard'); await click('scope-start'); await click('scope-approve'); await wait("document.getElementById('scope-status').textContent.includes('Acquisition completed')", 'Scope did not reacquire after the stale-capture check');
  await evaluate("document.getElementById('device-select').value='simulation';document.getElementById('scope-wav-rate').value='preserve'");
  await click('scope-export-record'); const recordPath = path.join(downloads, 'nodevision-scope-acquisition.json'); let recordBytes;
  for (let i = 0; i < 200 && !recordBytes; i++) { try { recordBytes = await fs.readFile(recordPath); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  const record = JSON.parse(recordBytes.toString());
  check(record.rawCodes.length === 1000 && record.channels[0].origin < 0 && record.channels[0].samples.every((value, index) => Math.abs(value - (record.rawCodes[index] - record.calibration.yOffset) * record.calibration.yMultiplier - record.calibration.yZero) < 1e-12), 'exported fake Tek acquisition retains raw codes, calibrated volts and negative timing');
  await evaluate("document.getElementById('new-rate').value='10000'"); await click('new'); await click('scope-wav-apply');
  check(await evaluate("document.getElementById('document-info').textContent.includes('10000 Hz, 1000 frames')"), 'new WAV can preserve the exact fake-scope sample rate');
  await click('export'); const preservedPath = path.join(downloads, 'nodevision-recording.wav'); let preservedBytes;
  for (let i = 0; i < 200 && !preservedBytes; i++) { try { preservedBytes = await fs.readFile(preservedPath); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  const preservedDecode = spawnSync('python3', ['-c', "import sys,json,wave,struct; r=json.load(open(sys.argv[1])); w=wave.open(sys.argv[2],'rb'); n=w.getnframes(); x=struct.unpack('<%dh'%n,w.readframes(n)); assert w.getframerate()==10000 and w.getnchannels()==1 and n==len(r['rawCodes']); assert max(abs(x[i]-r['rawCodes'][i]*r['calibration']['yMultiplier']/5*32768) for i in range(n))<=1", recordPath, preservedPath]);
  check(preservedBytes && preservedDecode.status === 0, `independent decoder confirms preserved-rate PCM matches fake raw codes within one quantization step: ${preservedDecode.stderr}`);
  await fs.unlink(preservedPath);
  await click('undo'); await evaluate("document.getElementById('new-rate').value='48000'"); await click('new');
  await click('scope-wav-apply');
  check(await evaluate("document.getElementById('status').textContent.includes('rates differ') && document.getElementById('document-info').textContent.includes('0 frames')"), 'scope transfer refuses an implicit sample-rate change without editing the WAV');
  await evaluate("document.getElementById('scope-wav-rate').value='resample';document.getElementById('scope-wav-scale').value='0.1'");
  await click('scope-wav-apply');
  check(await evaluate("document.getElementById('status').textContent.includes('exceeds the chosen voltage scale') && document.getElementById('document-info').textContent.includes('0 frames')"), 'scope transfer refuses an undersized voltage scale');
  await evaluate("document.getElementById('scope-wav-scale').value='5';document.getElementById('device-select').value='scope-capture'"); await click('record');
  await wait("document.getElementById('status').textContent.startsWith('review:')", 'Fake Tek conversion did not stage through Record'); await click('apply');
  check(await evaluate("document.getElementById('document-info').textContent.includes('4800 frames') && document.getElementById('scope-wav-info').textContent.includes('48000 Hz')"), 'fake Tek capture is explicitly resampled and applied through Record to the WAV');
  await evaluate("document.getElementById('device-select').value='simulation'");
  await click('scope-wav-manifest'); await click('export');
  const manifestPath = path.join(downloads, 'nodevision-scope-wav-manifest.json'), scopeWavPath = path.join(downloads, 'nodevision-recording.wav');
  let manifestBytes, scopeWav;
  for (let i = 0; i < 200 && (!manifestBytes || !scopeWav); i++) { try { manifestBytes = await fs.readFile(manifestPath); scopeWav = await fs.readFile(scopeWavPath); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  const manifest = JSON.parse(manifestBytes.toString());
  check(manifest.wavSha256 === createHash('sha256').update(scopeWav).digest('hex') && manifest.acquisitionId === record.id && manifest.sourceTimeOrigin < 0 && manifest.unitsPerFullScale === 5 && manifest.sourceFrames === 1000 && manifest.destinationFrames === 4800 && manifest.instrumentCalibration.yMultiplier === 0.01, 'scope manifest binds acquisition identity, timing, scale and fake calibration to the exact WAV bytes');
  if (process.env.NV_SCOPE_TEST_HANDOFF_DIR) {
    await fs.writeFile(path.join(process.env.NV_SCOPE_TEST_HANDOFF_DIR, 'released.wav'), scopeWav, { flag: 'wx' });
    await fs.writeFile(path.join(process.env.NV_SCOPE_TEST_HANDOFF_DIR, 'source-manifest.json'), manifestBytes, { flag: 'wx' });
    await fs.writeFile(path.join(process.env.NV_SCOPE_TEST_HANDOFF_DIR, 'source-acquisition.json'), recordBytes, { flag: 'wx' });
  }
  const decoded = spawnSync('python3', ['-c', "import sys,wave,struct; w=wave.open(sys.argv[1],'rb'); s=struct.unpack('<%dh'%w.getnframes(),w.readframes(w.getnframes())); assert w.getframerate()==48000 and w.getnchannels()==1 and len(s)==4800 and max(s)>6000 and min(s)<-6000", scopeWavPath]);
  check(decoded.status === 0, `independent Python WAV decode confirms the converted fake scope samples: ${decoded.stderr}`);
  await click('undo'); check(await evaluate("document.getElementById('document-info').textContent.includes('0 frames')"), 'scope conversion is one undoable edit');
  await click('scope-wav-manifest'); check(await evaluate("document.getElementById('status').textContent.includes('No manifest matches')"), 'manifest export rejects a different document revision');
  await click('redo'); check(await evaluate("document.getElementById('document-info').textContent.includes('4800 frames')"), 'scope conversion can be redone');
  await click('private-save'); await wait("document.getElementById('status').textContent==='Private recording saved.' && /^[a-f0-9]{48}$/.test(document.getElementById('private-recordings').value)", 'Converted scope WAV did not save');
  const scopeId = await evaluate("document.getElementById('private-recordings').value");
  await close(); await open(); await click('private-refresh'); await wait(`document.getElementById('private-recordings').value===${JSON.stringify(scopeId)}`, 'Converted scope WAV was not listed'); await click('private-open');
  await wait("document.getElementById('status').textContent==='Opened a private recording.' && document.getElementById('document-info').textContent.includes('4800 frames')", 'Converted scope WAV did not reopen');
  const scopeSaved = await (await createProtectedRecordingStore({ directory: storage })).load(scopeId);
  check(createHash('sha256').update(new Uint8Array(scopeSaved.bytes)).digest('hex') === manifest.wavSha256, 'private converted scope WAV survives browser closure and matches the exported manifest');
  await click('scope-wav-manifest'); check(await evaluate("document.getElementById('status').textContent.includes('No manifest matches') && document.getElementById('scope-wav-info').textContent.includes('No scope manifest is associated')"), 'reopened WAV does not silently inherit an old manifest');
  const documentRoot = await call('DOM.getDocument', {}, session), attachInput = await call('DOM.querySelector', { nodeId: documentRoot.root.nodeId, selector: '#scope-wav-attach' }, session);
  const invalidScopeManifest = path.join(temp, 'invalid-scope-manifest.json'), oversizedScopeManifest = path.join(temp, 'oversized-scope-manifest.json');
  await fs.writeFile(invalidScopeManifest, '{invalid'); await fs.writeFile(oversizedScopeManifest, 'x'.repeat(128 * 1024 + 1));
  await call('DOM.setFileInputFiles', { nodeId: attachInput.nodeId, files: [invalidScopeManifest] }, session); await wait("document.getElementById('status').textContent.includes('not valid JSON')", 'Invalid scope manifest was not rejected');
  await call('DOM.setFileInputFiles', { nodeId: attachInput.nodeId, files: [oversizedScopeManifest] }, session); await wait("document.getElementById('status').textContent.includes('exceeds the size limit')", 'Oversized scope manifest was not rejected');
  let deepScopeValue = 1; for (let i = 0; i < 33; i++) deepScopeValue = { child: deepScopeValue };
  const complexScopeManifest = path.join(temp, 'complex-scope-manifest.json'); await fs.writeFile(complexScopeManifest, JSON.stringify({ ...manifest, extra: deepScopeValue }));
  await call('DOM.setFileInputFiles', { nodeId: attachInput.nodeId, files: [complexScopeManifest] }, session); await wait("document.getElementById('status').textContent.includes('Manifest structure is too complex')", 'Deep scope manifest was not rejected');
  const badHistoryManifest = path.join(temp, 'bad-history-scope-manifest.json'); await fs.writeFile(badHistoryManifest, JSON.stringify({ ...manifest, priorScopeEdits: 42 }));
  await call('DOM.setFileInputFiles', { nodeId: attachInput.nodeId, files: [badHistoryManifest] }, session); await wait("document.getElementById('status').textContent.includes('Unsupported scope manifest history')", 'Malformed scope history was not rejected');
  const falseHashManifest = path.join(temp, 'false-history-hash.json'); await fs.writeFile(falseHashManifest, JSON.stringify({ ...manifest, priorScopeEdits: [{ wavSha256: 'unverified' }] }));
  await evaluate("document.getElementById('status').textContent='Waiting for history validation.'");
  await call('DOM.setFileInputFiles', { nodeId: attachInput.nodeId, files: [falseHashManifest] }, session); await wait("document.getElementById('status').textContent.includes('Unsupported scope manifest history')", 'Unverified historical hash was not rejected');
  check(await evaluate("document.getElementById('document-info').textContent.includes('4800 frames') && document.getElementById('scope-wav-info').textContent.includes('No scope manifest is associated')"), 'malformed, oversized, deeply nested and invalid-history scope manifests are rejected without editing or association');
  const wrongScopeManifest = path.join(temp, 'wrong-scope-manifest.json'); await fs.writeFile(wrongScopeManifest, JSON.stringify({ ...manifest, wavSha256: '0'.repeat(64) }));
  await call('DOM.setFileInputFiles', { nodeId: attachInput.nodeId, files: [wrongScopeManifest] }, session);
  await wait("document.getElementById('status').textContent.includes('does not match the current WAV')", 'Mismatched scope manifest was not rejected');
  await click('scope-wav-manifest'); check(await evaluate("document.getElementById('status').textContent.includes('No manifest matches')"), 'mismatched scope manifest cannot be exported');
  await evaluate("window.__manifestText=File.prototype.text;File.prototype.text=function(){const file=this;return new Promise(resolve=>{window.__releaseScopeManifest=async()=>resolve(await window.__manifestText.call(file))})}");
  await call('DOM.setFileInputFiles', { nodeId: attachInput.nodeId, files: [manifestPath] }, session); await wait('!!window.__releaseScopeManifest', 'Scope manifest read was not held');
  await click('new'); await evaluate('window.__releaseScopeManifest();File.prototype.text=window.__manifestText');
  await wait("document.getElementById('status').textContent.includes('WAV changed while reading the manifest')", 'Late scope manifest was not rejected');
  check(await evaluate("document.getElementById('document-info').textContent.includes('0 frames')"), 'late manifest cannot attach to a replacement WAV');
  await click('private-open'); await wait("document.getElementById('status').textContent==='Opened a private recording.'", 'Scope WAV did not reopen after stale attachment');
  await evaluate("window.__realScopeDigest=crypto.subtle.digest.bind(crypto.subtle);crypto.subtle.digest=(...args)=>new Promise(resolve=>{window.__releaseScopeDigest=async()=>resolve(await window.__realScopeDigest(...args))})");
  await call('DOM.setFileInputFiles', { nodeId: attachInput.nodeId, files: [manifestPath] }, session); await wait('!!window.__releaseScopeDigest', 'Scope manifest hashing was not held');
  await click('new'); await evaluate('window.__releaseScopeDigest();crypto.subtle.digest=window.__realScopeDigest');
  await wait("document.getElementById('status').textContent.includes('WAV changed while reading the manifest')", 'Late scope manifest hash was not rejected');
  check(await evaluate("document.getElementById('document-info').textContent.includes('0 frames')"), 'late manifest hashing cannot attach to a replacement WAV');
  await click('private-open'); await wait("document.getElementById('status').textContent==='Opened a private recording.'", 'Scope WAV did not reopen after stale hashing');
  let boundaryScopeValue = 1; for (let i = 0; i < 31; i++) boundaryScopeValue = { child: boundaryScopeValue };
  const boundaryScopeManifest = path.join(temp, 'boundary-scope-manifest.json'); await fs.writeFile(boundaryScopeManifest, JSON.stringify({ ...manifest, extra: boundaryScopeValue }));
  await call('DOM.setFileInputFiles', { nodeId: attachInput.nodeId, files: [boundaryScopeManifest] }, session); await wait("document.getElementById('status').textContent.includes('Matching scope manifest attached')", 'Boundary scope manifest did not attach');
  await evaluate("document.getElementById('scope-instrument').value='mock';document.getElementById('scope-channel').value='ch1';document.getElementById('scope-rate').value='10000';document.getElementById('scope-wav-rate').value='resample'");
  await click('scope-start'); await wait("document.getElementById('scope-review').open", 'Boundary-history scope review did not open'); await click('scope-approve'); await wait("document.getElementById('scope-status').textContent.includes('Acquisition completed')", 'Boundary-history scope capture failed');
  await click('scope-wav-apply'); await wait("document.getElementById('status').textContent.includes('Manifest structure is too complex')", 'Complex history did not reject the next scope edit');
  await fs.unlink(scopeWavPath); await click('export'); let boundaryWav; for (let i = 0; i < 200 && boundaryWav?.length !== scopeWav.length; i++) { try { boundaryWav = await fs.readFile(scopeWavPath); } catch {} if (boundaryWav?.length !== scopeWav.length) await new Promise(resolve => setTimeout(resolve, 25)); }
  check(boundaryWav && createHash('sha256').update(boundaryWav).digest('hex') === manifest.wavSha256, 'complex prior history rejects a later scope edit before changing WAV bytes');
  await call('DOM.setFileInputFiles', { nodeId: attachInput.nodeId, files: [manifestPath] }, session);
  await wait("document.getElementById('status').textContent.includes('Matching scope manifest attached')", 'Matching scope manifest did not attach');
  check(await evaluate("document.getElementById('scope-wav-info').textContent.includes('not authenticated')"), 'reattached manifest is explicitly identified as unauthenticated');
  const olderManifest = path.join(temp, 'older-scope-manifest.json'), newerManifest = path.join(temp, 'newer-scope-manifest.json');
  await fs.writeFile(olderManifest, JSON.stringify({ ...manifest, testSelection: 'older' })); await fs.writeFile(newerManifest, JSON.stringify({ ...manifest, testSelection: 'newer' }));
  await evaluate("window.__manifestText=File.prototype.text;window.__holdFirstManifest=true;File.prototype.text=function(){const file=this;if(window.__holdFirstManifest){window.__holdFirstManifest=false;return new Promise(resolve=>{window.__releaseOlderScopeManifest=async()=>resolve(await window.__manifestText.call(file))})}return window.__manifestText.call(file)};document.getElementById('status').textContent='Waiting for newer manifest.'");
  await call('DOM.setFileInputFiles', { nodeId: attachInput.nodeId, files: [olderManifest] }, session); await wait('!!window.__releaseOlderScopeManifest', 'Older scope manifest was not held');
  await call('DOM.setFileInputFiles', { nodeId: attachInput.nodeId, files: [newerManifest] }, session); await wait("document.getElementById('status').textContent.includes('Matching scope manifest attached')", 'Newer scope manifest did not attach');
  await evaluate('(async()=>{await window.__releaseOlderScopeManifest();File.prototype.text=window.__manifestText})()');
  await fs.unlink(manifestPath); await click('scope-wav-manifest'); let reattachedManifest;
  for (let i = 0; i < 200 && !reattachedManifest; i++) { try { reattachedManifest = JSON.parse(await fs.readFile(manifestPath, 'utf8')); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  check(reattachedManifest?.wavSha256 === manifest.wavSha256 && reattachedManifest.acquisitionId === record.id && reattachedManifest.instrumentCalibration.yMultiplier === 0.01 && reattachedManifest.testSelection === 'newer', 'matching manifest can be reattached after reopen and a late older selection cannot replace it');
  await evaluate("window.__realScopeDigest=crypto.subtle.digest.bind(crypto.subtle);crypto.subtle.digest=(...args)=>{crypto.subtle.digest=window.__realScopeDigest;return new Promise(resolve=>{window.__releaseOlderScopeDigest=async()=>resolve(await window.__realScopeDigest(...args))})};document.getElementById('status').textContent='Waiting for newer manifest.'");
  await call('DOM.setFileInputFiles', { nodeId: attachInput.nodeId, files: [olderManifest] }, session); await wait('!!window.__releaseOlderScopeDigest', 'Older scope manifest hash was not held');
  await call('DOM.setFileInputFiles', { nodeId: attachInput.nodeId, files: [newerManifest] }, session); await wait("document.getElementById('status').textContent.includes('Matching scope manifest attached')", 'Newer scope manifest did not attach during older hashing');
  await evaluate('(async()=>{await window.__releaseOlderScopeDigest()})()'); await fs.unlink(manifestPath); await click('scope-wav-manifest'); let digestRaceManifest;
  for (let i = 0; i < 200 && !digestRaceManifest; i++) { try { digestRaceManifest = JSON.parse(await fs.readFile(manifestPath, 'utf8')); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  check(digestRaceManifest?.testSelection === 'newer', 'a late older manifest hash cannot replace a newer protected selection');
  await evaluate("document.getElementById('scope-instrument').value='mock';document.getElementById('scope-channel').value='ch1';document.getElementById('scope-rate').value='10000';document.getElementById('scope-wav-rate').value='resample'");
  await click('scope-start'); await wait("document.getElementById('scope-review').open", 'New scope review did not open after manifest attachment'); await click('scope-approve');
  await wait("document.getElementById('scope-status').textContent.includes('Acquisition completed')", 'New scope capture failed after manifest attachment'); await click('scope-wav-apply');
  await fs.unlink(manifestPath); await click('scope-wav-manifest'); let continuedManifest;
  for (let i = 0; i < 200 && !continuedManifest; i++) { try { continuedManifest = JSON.parse(await fs.readFile(manifestPath, 'utf8')); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  check(continuedManifest?.priorScopeEdits?.some(item => item.acquisitionId === record.id) && continuedManifest.priorScopeEditsNote.includes('not have individual WAV hashes'), 'a later scope edit carries the reattached source declaration with explicit history limits');
  await click('undo'); check(await evaluate("document.getElementById('document-info').textContent.includes('4800 frames') && document.getElementById('scope-wav-info').textContent.includes('manifest is available')"), 'undo restores the reopened WAV and its manifest status after a later scope edit');
  await click('scope-wav-apply'); await click('undo');
  await call('DOM.setFileInputFiles', { nodeId: attachInput.nodeId, files: [newerManifest] }, session); await wait("document.getElementById('status').textContent.includes('Matching scope manifest attached')", 'Scope manifest did not reattach before another edit');
  await click('scope-wav-apply'); await click('undo'); await fs.unlink(manifestPath); await click('scope-wav-manifest'); let retainedManifest;
  for (let i = 0; i < 200 && !retainedManifest; i++) { try { retainedManifest = JSON.parse(await fs.readFile(manifestPath, 'utf8')); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  check(retainedManifest?.acquisitionId === record.id && retainedManifest.testSelection === 'newer', 'a recently reattached manifest remains available after branching edits and undo');
  await click('new'); check(await evaluate("document.getElementById('scope-wav-info').textContent.includes('No scope manifest is associated')"), 'replacing the WAV clears the displayed manifest association');
  await close(); await fs.rm(storage, { recursive: true }); await fs.mkdir(storage, { mode: 0o700 }); await fs.unlink(scopeWavPath); await fs.unlink(manifestPath); await fs.unlink(recordPath); await open();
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
    await click('scope-wav-apply');
    check(await evaluate("document.getElementById('status').textContent.includes('acquire a waveform first')"), 'a revoked later scope acquisition cannot transfer an older capture');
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

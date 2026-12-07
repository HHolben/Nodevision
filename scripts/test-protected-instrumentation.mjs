// Nodevision/scripts/test-protected-instrumentation.mjs
// This script tests the experimental protected origin against a disposable authenticated Nodevision workspace in Chromium.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { stopBrowser } from './r1/stop-browser.mjs';
import { startProtectedInstrumentationServer } from '../ApplicationSystem/Instrumentation/ProtectedInstrumentationServer.mjs';
import { encodeWav } from '../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = await fs.mkdtemp('/tmp/nv-instrumentation-'); process.env.NODEVISION_ROOT = temp;
let protectedServer, ordinary, fakeMediaServer, browser, ws;
try {
  await fs.mkdir(path.join(temp, 'Notebook'));
  const { default: createApp } = await import('../ApplicationSystem/server.mjs');
  const app = await createApp({ runtimeRoot: temp, applicationSystemRoot: path.join(repo, 'ApplicationSystem'), nodeModulesDir: path.join(repo, 'ApplicationSystem/node_modules'), host: '127.0.0.1', port: 0 });
  ordinary = http.createServer(app); await new Promise((resolve, reject) => { ordinary.once('error', reject); ordinary.listen(0, '127.0.0.1', resolve); });
  protectedServer = await startProtectedInstrumentationServer({ generatedMediaProbe: true });
  const launchStatus = await new Promise((resolve, reject) => { http.get(protectedServer.launchUrl, response => { response.resume(); response.on('end', () => resolve(response.statusCode)); }).on('error', reject); });
  if (launchStatus !== 303) throw Error('Protected launch was not accepted');
  const fakeAudioPath = path.join(temp, 'fake-microphone.wav');
  const requestedFakeChannels = Number(process.env.NODEVISION_TEST_FAKE_CHANNELS || 2);
  if (![1, 2].includes(requestedFakeChannels)) throw Error('Invalid fake channel count');
  const fakeInputChannels = [440, 880].slice(0, requestedFakeChannels).map(frequency => Float32Array.from({ length: 48000 }, (_, i) => 0.2 * Math.sin(2 * Math.PI * frequency * i / 48000)));
  await fs.writeFile(fakeAudioPath, new Uint8Array(encodeWav({ sampleRate: 48000, channels: fakeInputChannels })));
  const ordinaryUrl = `http://127.0.0.1:${ordinary.address().port}/`, entry = await fetch(protectedServer.url);
  if (!entry.ok || !entry.headers.get('content-security-policy')?.includes("frame-ancestors 'none'") || entry.headers.get('cross-origin-opener-policy') !== 'same-origin' || !entry.headers.get('permissions-policy')?.includes('microphone=()')) throw Error('Protected response policy missing');
  if ((await fetch(protectedServer.url, { headers: { 'sec-fetch-site': 'same-site', origin: ordinaryUrl.slice(0, -1) } })).status !== 403) throw Error('Cross-origin request reached protected app');
  if ((await fetch(new URL('api/recording', protectedServer.url))).status !== 404 || (await fetch(protectedServer.url, { method: 'POST' })).status !== 404) throw Error('Unexpected protected persistence or command endpoint');
  browser = spawn('chromium', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${fakeAudioPath}`, '--window-size=1200,900', '--remote-debugging-port=0', `--user-data-dir=${temp}/browser`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output = ''; const timer = setTimeout(() => reject(Error('Chromium endpoint timeout')), 20000); browser.stderr.on('data', data => { output += data; const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timer); resolve(match[1]); } }); browser.on('exit', () => reject(Error('Chromium exited'))); });
  ws = new WebSocket(endpoint); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let sequence = 0; const pending = new Map();
  ws.onmessage = event => { const message = JSON.parse(event.data), item = pending.get(message.id); if (item) { pending.delete(message.id); message.error ? item.reject(Error(message.error.message)) : item.resolve(message.result); } };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const ordinaryTarget = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page');
  const ordinarySession = (await call('Target.attachToTarget', { targetId: ordinaryTarget.targetId, flatten: true })).sessionId;
  await call('Page.navigate', { url: ordinaryUrl }, ordinarySession);
  const evaluate = async (expression, sessionId) => {
    const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  const ready = async (sessionId, selector) => {
    for (let i = 0; i < 200; i++) {
      try { if (await evaluate(`document.readyState === 'complete' && !!document.querySelector(${JSON.stringify(selector)})`, sessionId)) return; } catch { /* The target may still be navigating. */ }
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw Error(`Page did not load ${selector}`);
  };
  await ready(ordinarySession, '#login-form');
  await evaluate(`(async()=>{ for(let i=0;i<200&&!document.querySelector('#login-form');i++) await new Promise(r=>setTimeout(r,50)); const f=document.querySelector('#login-form'); f.elements.username.value='admin'; f.elements.password.value='admin'; f.requestSubmit(); for(let i=0;i<200&&document.querySelector('#app-shell')?.classList.contains('hidden');i++) await new Promise(r=>setTimeout(r,50)); if(document.querySelector('#app-shell')?.classList.contains('hidden')) throw Error('Login failed'); })()`, ordinarySession);
  const target = await call('Target.createTarget', { url: protectedServer.url });
  const sessionId = (await call('Target.attachToTarget', { targetId: target.targetId, flatten: true })).sessionId;
  await ready(sessionId, '#record');
  const expression = await fs.readFile(new URL('./protected-instrumentation-browser-case.mjs', import.meta.url), 'utf8');
  const result = await evaluate(expression, sessionId);
  const waitFor = async (expression, label) => { for (let i = 0; i < 240; i++) { if (await evaluate(expression, sessionId)) return; await new Promise(resolve => setTimeout(resolve, 25)); } throw Error(label); };
  const clickTrusted = async id => {
    await evaluate(`document.getElementById(${JSON.stringify(id)}).scrollIntoView({block:'center'})`, sessionId);
    await evaluate('new Promise(requestAnimationFrame)', sessionId);
    const point = await evaluate(`(()=>{const r=document.getElementById(${JSON.stringify(id)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`, sessionId);
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point }, sessionId);
    await call('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point }, sessionId);
  };
  await evaluate("document.getElementById('record').click()", sessionId);
  await waitFor("document.getElementById('review').open", 'review did not open');
  await evaluate("window.postMessage({operation:'approve',principal:'forged'},'*')", sessionId);
  await new Promise(resolve => setTimeout(resolve, 100));
  if (!await evaluate("document.getElementById('review').open", sessionId)) throw Error('Forged message affected the permission review');
  result.checks.push('forged permission message does not approve the review');
  await evaluate("document.getElementById('approve').click()", sessionId);
  if (!await evaluate("document.getElementById('review').open && document.getElementById('status').textContent.includes('direct user action')", sessionId)) throw Error('Synthetic approval was not refused');
  result.checks.push('synthetic permission approval is refused');
  await clickTrusted('deny'); await waitFor("!document.getElementById('review').open", 'denial did not close review');
  result.checks.push('trusted denial leaves acquisition unopened');
  await evaluate("document.getElementById('record').click()", sessionId); await waitFor("document.getElementById('review').open", 'cancel review did not open');
  await call('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, sessionId);
  await call('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, sessionId);
  await waitFor("document.getElementById('status').textContent === 'Acquisition review cancelled.'", 'dismissed review did not cancel');
  result.checks.push('dismissing a review cancels the pending request');
  await evaluate("document.getElementById('record').click()", sessionId); await waitFor("document.getElementById('review').open", 'cancel button review did not open');
  await clickTrusted('cancel-review');
  await waitFor("document.getElementById('status').textContent === 'Acquisition review cancelled.'", 'cancel button did not cancel the review');
  result.checks.push('cancel button closes the pending review');
  await evaluate("document.getElementById('record').click()", sessionId); await waitFor("document.getElementById('review').open", 'second review did not open');
  await clickTrusted('approve'); await waitFor("document.getElementById('status').textContent.startsWith('review:')", 'approved simulation did not complete');
  await evaluate("document.getElementById('apply').click()", sessionId);
  await waitFor("document.getElementById('document-info').textContent.includes('24000 frames')", 'recording was not applied');
  result.checks.push('trusted approval applies simulated PCM through DMS');
  await clickTrusted('prepare-playback');
  await evaluate("document.getElementById('playback').muted=true", sessionId);
  await evaluate("document.getElementById('play').click()", sessionId);
  if (!await evaluate("document.getElementById('status').textContent.includes('direct user action') && document.getElementById('playback').paused", sessionId)) throw Error('Synthetic playback was not refused');
  await clickTrusted('play');
  await waitFor("document.getElementById('status').textContent === 'Playing the recording in this window.'", 'protected playback did not start');
  const playback = await evaluate("(()=>{const a=document.getElementById('playback');return a.hidden && !a.controls && !a.paused && a.src.startsWith('blob:')})()", sessionId);
  if (!playback) throw Error('Protected muted playback was not ready');
  await clickTrusted('pause');
  result.checks.push('protected WAV plays in the window with muted output');
  await evaluate("document.getElementById('undo').click()", sessionId);
  if (!await evaluate("document.getElementById('document-info').textContent.includes('0 frames') && !document.getElementById('playback').hasAttribute('src')", sessionId)) throw Error('Undo failed or retained stale playback');
  await evaluate("document.getElementById('redo').click()", sessionId);
  if (!await evaluate("document.getElementById('document-info').textContent.includes('24000 frames')", sessionId)) throw Error('Redo failed');
  result.checks.push('undo and redo restore the protected WAV');
  await clickTrusted('scope-start'); await waitFor("document.getElementById('scope-review').open", 'scope review did not open');
  await evaluate("document.getElementById('scope-approve').click()", sessionId);
  if (!await evaluate("document.getElementById('scope-review').open", sessionId)) throw Error('Synthetic scope approval was accepted');
  await clickTrusted('scope-approve'); await waitFor("document.getElementById('scope-info').textContent.includes('1000 samples')", 'scope acquisition did not complete');
  if (!await evaluate("document.getElementById('scope-info').textContent.includes('-1.000 to 3.000 V') && document.getElementById('scope-info').textContent.includes('synthetic calibration') && document.getElementById('scope-waveform').getContext('2d').getImageData(0,0,800,160).data.some((v,i)=>i%4===3 && v>0)", sessionId)) throw Error('Simulated scope voltage plot was not rendered');
  result.checks.push('reviewed simulated scope plots CH1 in volts with synthetic calibration');
  await evaluate("document.getElementById('scope-channel').value='ch2'", sessionId);
  await clickTrusted('scope-start'); await waitFor("document.getElementById('scope-review').open", 'second scope review did not open');
  await clickTrusted('scope-approve'); await waitFor("document.getElementById('scope-info').textContent.includes('-2.000 to 0.000 V')", 'scope CH2 voltage acquisition did not complete');
  result.checks.push('scope channel selection retains distinct simulated voltage ranges');
  await evaluate("document.getElementById('scope-channel').value='ch1';document.getElementById('scope-instrument').value='tek-fake'", sessionId);
  await clickTrusted('scope-start'); await waitFor("document.getElementById('scope-review').open", 'fake Tek review did not open');
  if (!await evaluate("document.getElementById('scope-review-details').textContent.includes('fake-transport')", sessionId)) throw Error('Fake Tek not identified');
  await clickTrusted('scope-approve'); await waitFor("document.getElementById('scope-view').textContent.includes('0.00010000 s/sample') && document.getElementById('scope-status').textContent.includes('completed')", 'fake Tek acquisition did not complete');
  if (!await evaluate("document.getElementById('scope-measurements').textContent.includes('Vpp 2.0000 V')", sessionId)) throw Error('Fake Tek calibration was not plotted');
  result.checks.push('reviewed fake Tek transport acquires and displays calibrated volts');
  await clickTrusted('generator-configure'); await waitFor("document.getElementById('generator-review').open", 'generator configuration review did not open');
  await clickTrusted('generator-approve'); await waitFor("document.getElementById('generator-status').textContent.includes('Configured')", 'generator did not configure');
  await clickTrusted('generator-enable'); await waitFor("document.getElementById('generator-review').open", 'generator enable review did not open');
  await clickTrusted('generator-approve'); await waitFor("document.getElementById('generator-status').textContent.includes('output enabled')", 'generator did not enable');
  await clickTrusted('generator-connect');
  await evaluate("document.getElementById('scope-instrument').value='virtual';document.getElementById('scope-rate').value='100000'", sessionId);
  await clickTrusted('scope-start'); await waitFor("document.getElementById('scope-review').open", 'virtual scope review did not open');
  await clickTrusted('scope-approve');
  await waitFor("document.getElementById('scope-measurements').textContent.includes('1000.0 Hz')", 'virtual laboratory frequency did not appear');
  if (!await evaluate("document.getElementById('scope-measurements').textContent.includes('Vpp 2.0000 V') && document.getElementById('scope-measurements').textContent.includes('RMS 0.7071 V')", sessionId)) throw Error('Virtual laboratory measurements differ from expected sine');
  const waveformDownload = path.join(temp, 'scope-downloads'); await fs.mkdir(waveformDownload);
  await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: waveformDownload });
  await evaluate("window.confirm=()=>false", sessionId); await clickTrusted('scope-export');
  if ((await fs.readdir(waveformDownload)).length) throw Error('Declined waveform export created a file');
  await evaluate("window.confirm=()=>true", sessionId); await clickTrusted('scope-export');
  let waveformCsv;
  for (let i = 0; i < 200; i++) { try { waveformCsv = await fs.readFile(path.join(waveformDownload, 'nodevision-waveform.csv'), 'utf8'); break; } catch (error) { if (error.code !== 'ENOENT') throw error; await new Promise(resolve => setTimeout(resolve, 25)); } }
  if (!waveformCsv || !waveformCsv.startsWith('channel,time_s,voltage_V\r\n"CH1",0,0\r\n') || waveformCsv.trim().split('\n').length !== 1001) throw Error('Waveform CSV lost calibrated samples or timing');
  result.checks.push('confirmed waveform CSV exports every original calibrated sample; declining exports nothing');
  await evaluate("document.getElementById('scope-rate').value='102400';document.getElementById('scope-length').value='1024'", sessionId);
  await clickTrusted('scope-start'); await waitFor("document.getElementById('scope-review').open", 'spectrum waveform review did not open');
  await clickTrusted('scope-approve'); await waitFor("document.getElementById('scope-info').textContent.includes('1024 samples')", 'spectrum waveform did not arrive');
  await clickTrusted('scope-analyze-spectrum');
  if (!await evaluate("document.getElementById('scope-spectrum-info').textContent.includes('dominant 1000.00 Hz') && document.getElementById('scope-spectrum-info').textContent.includes('1.0000 V peak')", sessionId)) throw Error('Spectrum did not measure the known coherent sine');
  result.checks.push('spectrum analysis measures the coherent 1 kHz, 1 V peak sine from acquired samples');
  await evaluate("document.getElementById('generator-destination').value='ch2'", sessionId); await clickTrusted('generator-connect');
  if (!await evaluate("document.getElementById('generator-connection').textContent.includes('CH1') && document.getElementById('generator-connection').textContent.includes('CH2')", sessionId)) throw Error('Both virtual connections were not retained');
  if (!await evaluate("(()=>{const text=document.getElementById('generator-connection').textContent;return text.includes('sampled signal')&&text.includes('permission granted')&&text.includes('owned by Protected function generator')})()", sessionId)) throw Error('Virtual generator connection details are incomplete');
  await evaluate("document.getElementById('scope-channel').value='ch2'", sessionId); await clickTrusted('scope-start');
  await waitFor("document.getElementById('scope-review').open", 'CH2 virtual review did not open'); await clickTrusted('scope-approve');
  await waitFor("document.getElementById('scope-view').textContent.startsWith('CH2')", 'CH2 virtual acquisition did not complete');
  if (!await evaluate("document.getElementById('scope-measurements').textContent.includes('Vpp 2.0000 V')", sessionId)) throw Error('CH2 virtual signal was not calibrated');
  await evaluate("document.getElementById('scope-channel').value='ch1'", sessionId);
  result.checks.push('one simulated output connects to both scope inputs for independently reviewed sequential captures');


  await evaluate("document.getElementById('scope-trigger').value='rising';document.getElementById('scope-threshold').value='0.1'", sessionId);
  await clickTrusted('scope-start'); await waitFor("document.getElementById('scope-review').open", 'trigger review did not open');
  await clickTrusted('scope-approve'); await waitFor("document.getElementById('scope-view').textContent.includes('origin -0.0025000 s')", 'trigger origin was not rendered');
  result.checks.push('virtual rising-edge trigger preserves a negative pre-trigger origin');
  await clickTrusted('generator-disable');
  if (!await evaluate("document.getElementById('generator-status').textContent.includes('disabled')", sessionId)) throw Error('Virtual generator did not disable');
  await clickTrusted('scope-start'); await waitFor("document.getElementById('scope-review').open", 'disabled source review did not open');
  await clickTrusted('scope-approve'); await waitFor("document.getElementById('scope-status').textContent.includes('disabled')", 'disabled source did not fail');
  result.checks.push('disabled virtual output fails acquisition without substituting simulated data');
  await evaluate("document.getElementById('generator-waveform').value='square';document.getElementById('generator-frequency').value='2000';document.getElementById('generator-amplitude').value='4';document.getElementById('generator-offset').value='1';document.getElementById('generator-duty').value='25';document.getElementById('scope-trigger').value='immediate'", sessionId);
  await clickTrusted('generator-configure'); await waitFor("document.getElementById('generator-review').open", 'second generator configuration review did not open');
  await clickTrusted('generator-approve'); await clickTrusted('generator-enable'); await waitFor("document.getElementById('generator-review').open", 'second output review did not open');
  await clickTrusted('generator-approve'); await clickTrusted('scope-start'); await waitFor("document.getElementById('scope-review').open", 'updated virtual scope review did not open');
  await clickTrusted('scope-approve'); await waitFor("document.getElementById('scope-measurements').textContent.includes('Vpp 4.0000 V')", 'updated square waveform did not arrive');
  const squareMeasurements = await evaluate("document.getElementById('scope-measurements').textContent", sessionId);
  const frequencyMatch = squareMeasurements.match(/([0-9.]+) Hz/), dutyMatch = squareMeasurements.match(/duty ([0-9.]+)%/);
  if (!frequencyMatch || Math.abs(Number(frequencyMatch[1]) - 2000) > 20 || !dutyMatch || Math.abs(Number(dutyMatch[1]) - 25) > 3) throw Error(`Unexpected updated square measurements: ${squareMeasurements}`);
  await clickTrusted('generator-revoke'); await waitFor("document.getElementById('generator-status').textContent.includes('revoked')", 'output revocation did not complete');
  await waitFor("document.getElementById('generator-state').textContent.includes('revoked')", 'output session did not report revocation');
  result.checks.push('reconfigured square wave, frequency, amplitude, duty cycle and output revocation are reflected by the protected controls');
  await clickTrusted('settings-export');
  const settingsPath = path.join(waveformDownload, 'nodevision-virtual-settings.json'); let settingsBytes;
  for (let i = 0; i < 200; i++) { try { settingsBytes = await fs.readFile(settingsPath); break; } catch (error) { if (error.code !== 'ENOENT') throw error; await new Promise(resolve => setTimeout(resolve, 25)); } }
  if (!settingsBytes || JSON.parse(settingsBytes).generator.frequencyHz !== 2000) throw Error('Virtual settings did not export');
  await evaluate("document.getElementById('generator-frequency').value='777'", sessionId);
  await call('DOM.enable', {}, sessionId); const settingsRoot = await call('DOM.getDocument', {}, sessionId);
  const settingsInput = await call('DOM.querySelector', { nodeId: settingsRoot.root.nodeId, selector: '#settings-import' }, sessionId);
  await call('DOM.setFileInputFiles', { nodeId: settingsInput.nodeId, files: [settingsPath] }, sessionId);
  await waitFor("document.getElementById('settings-status').textContent.includes('controls only')", 'virtual settings did not import');
  if (!await evaluate("document.getElementById('generator-frequency').value==='2000' && document.getElementById('generator-state').textContent.includes('revoked')", sessionId)) throw Error('Settings import changed authorization or failed to restore controls');
  result.checks.push('virtual settings export and import restore controls without enabling the revoked output');
  const maliciousSettings = path.join(waveformDownload, 'malicious-settings.json'), alteredSettings = JSON.parse(settingsBytes);
  alteredSettings.enabled = true; await fs.writeFile(maliciousSettings, JSON.stringify(alteredSettings));
  await call('DOM.setFileInputFiles', { nodeId: settingsInput.nodeId, files: [maliciousSettings] }, sessionId);
  await waitFor("document.getElementById('settings-status').textContent.includes('Invalid laboratory settings')", 'authority-bearing settings were not rejected');
  if (!await evaluate("document.getElementById('generator-frequency').value==='2000' && document.getElementById('generator-state').textContent.includes('revoked')", sessionId)) throw Error('Rejected settings changed the generator');
  result.checks.push('authority-bearing settings are rejected without changing the protected output');



  result.checks.push('separately reviewed simulated output drives an explicitly connected scope and measures 1 kHz, 2 Vpp and 0.7071 V RMS');

  await evaluate("document.getElementById('record').click()", sessionId); await waitFor("document.getElementById('review').open", 'third review did not open');
  await clickTrusted('approve'); await waitFor("document.getElementById('status').textContent.startsWith('review:')", 'second simulated recording did not complete');
  await evaluate("document.getElementById('discard').click()", sessionId);
  if (!await evaluate("document.getElementById('document-info').textContent.includes('24000 frames')", sessionId)) throw Error('Discard changed the WAV');
  result.checks.push('discard leaves the committed waveform unchanged');
  const downloadDir = path.join(temp, 'downloads'); await fs.mkdir(downloadDir);
  await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloadDir });
  await evaluate("window.__nvExportPrompts=[];window.confirm=message=>{window.__nvExportPrompts.push(message);return false}", sessionId);
  await clickTrusted('export');
  await waitFor('window.__nvExportPrompts.length === 1', 'export confirmation was not shown');
  if (!await evaluate("window.__nvExportPrompts.length === 1 && window.__nvExportPrompts[0].includes('ordinary Nodevision workspace')", sessionId) || (await fs.readdir(downloadDir)).length) throw Error('Denied export did not preserve confidentiality');
  result.checks.push('declining an explicit export creates no file');
  await evaluate("window.confirm=message=>{window.__nvExportPrompts.push(message);return true}", sessionId);
  await clickTrusted('export');
  const exported = path.join(downloadDir, 'nodevision-recording.wav');
  let exportedBytes;
  for (let i = 0; i < 200; i++) { try { exportedBytes = await fs.readFile(exported); break; } catch (error) { if (error.code !== 'ENOENT') throw error; await new Promise(resolve => setTimeout(resolve, 25)); } }
  if (!exportedBytes || exportedBytes.toString('ascii', 0, 4) !== 'RIFF' || exportedBytes.length !== 48044) throw Error('Approved export is not the expected PCM WAV');
  result.checks.push('explicitly approved export writes a PCM WAV copy');
  await call('DOM.enable', {}, sessionId);
  const root = await call('DOM.getDocument', {}, sessionId);
  const input = await call('DOM.querySelector', { nodeId: root.root.nodeId, selector: '#open' }, sessionId);
  await call('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [exported] }, sessionId);
  await waitFor("document.getElementById('status').textContent.includes('Opened an in-memory PCM16 WAV copy')", 'exported WAV did not reopen');
  if (!await evaluate("document.getElementById('document-info').textContent.includes('24000 frames')", sessionId)) throw Error('Reopened WAV has unexpected frame count');
  result.checks.push('explicitly selected WAV copy reopens in protected memory');
  result.frames = await evaluate("document.getElementById('document-info').textContent", sessionId);
  const generatedFrames = Number(process.env.NODEVISION_TEST_GENERATED_FRAMES || 2048), generatedRate = Number(process.env.NODEVISION_TEST_GENERATED_RATE || 48000);
  if (!Number.isSafeInteger(generatedFrames) || generatedFrames < 128 || generatedFrames > 1440000 || ![44100, 48000].includes(generatedRate)) throw Error('Invalid generated capture configuration');
  const generatedCapabilities = await evaluate("({audioData:typeof AudioData,trackGenerator:typeof MediaStreamTrackGenerator,videoTrackGenerator:typeof VideoTrackGenerator})", sessionId);
  console.log('NV_GENERATED_MEDIA_CAPABILITIES ' + JSON.stringify(generatedCapabilities));
  const generatedMedia = await evaluate(`import('./generated-probe.js').then(module => module.runGeneratedMediaProbe(${generatedFrames}, ${generatedRate}))`, sessionId);
  const fakeProbe = await build({ entryPoints: [path.join(repo, 'ApplicationSystem/Instrumentation/test/FakeBrowserMicrophoneProbe.mjs')], bundle: true, write: false, platform: 'browser', format: 'esm', target: 'chrome110', logLevel: 'silent' });
  const prefix = new URL(protectedServer.url).pathname;
  fakeMediaServer = http.createServer(async (req, res) => {
    try {
      if (req.url === `${prefix}browser-media-probe.js`) { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); return res.end(fakeProbe.outputFiles[0].contents); }
      const response = await fetch(new URL(req.url, protectedServer.url));
      for (const name of ['content-type', 'content-security-policy', 'cross-origin-opener-policy', 'cross-origin-resource-policy', 'x-content-type-options', 'x-frame-options', 'cache-control']) if (response.headers.has(name)) res.setHeader(name, response.headers.get(name));
      res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=(), display-capture=()');
      res.writeHead(response.status); res.end(Buffer.from(await response.arrayBuffer()));
    } catch { res.writeHead(500).end(); }
  });
  await new Promise((resolve, reject) => { fakeMediaServer.once('error', reject); fakeMediaServer.listen(0, '127.0.0.1', resolve); });
  const fakeUrl = `http://127.0.0.1:${fakeMediaServer.address().port}${prefix}`;
  const fakeTarget = await call('Target.createTarget', { url: fakeUrl });
  const fakeSession = (await call('Target.attachToTarget', { targetId: fakeTarget.targetId, flatten: true })).sessionId;
  await ready(fakeSession, '#record');
  const fakeFrames = Number(process.env.NODEVISION_TEST_FAKE_FRAMES || 128);
  const fakeChannels = requestedFakeChannels, fakeRate = Number(process.env.NODEVISION_TEST_FAKE_RATE || 48000);
  if (!Number.isSafeInteger(fakeFrames) || fakeFrames < 128 || fakeFrames > 1440000 || ![1, 2].includes(fakeChannels) || ![44100, 48000].includes(fakeRate)) throw Error('Invalid fake capture configuration');
  const fakeBrowserMedia = await evaluate(`import('./browser-media-probe.js').then(module => module.runFakeBrowserMicrophoneProbe(${fakeFrames}, ${fakeChannels}, ${fakeRate}))`, fakeSession);
  await call('Target.activateTarget', { targetId: fakeTarget.targetId });
  await evaluate("window.__mediaCalls=0;window.__originalMedia=navigator.mediaDevices.getUserMedia;navigator.mediaDevices.getUserMedia=()=>{window.__mediaCalls++;throw Error('Unexpected capture')};document.getElementById('discover').click()", fakeSession);
  let fakeSelectable = false;
  for (let i = 0; i < 200 && !fakeSelectable; i++) {
    fakeSelectable = await evaluate("[...document.getElementById('device-select').options].some(o=>o.value.startsWith('browser:')&&!o.disabled)", fakeSession);
    if (!fakeSelectable) await new Promise(resolve => setTimeout(resolve, 25));
  }
  if (!fakeSelectable) throw Error('A visible specific fake microphone was not offered for inspection');
  const selectionSafe = await evaluate("(async()=>{const select=document.getElementById('device-select');select.value=[...select.options].find(o=>o.value.startsWith('browser:')&&!o.disabled).value;select.dispatchEvent(new Event('change'));document.getElementById('record').click();await new Promise(r=>setTimeout(r,50));return window.__mediaCalls===0 && document.getElementById('status').textContent.includes('Enroll microphone discovery')})()", fakeSession);
  if (!selectionSafe) throw Error('Passive fake microphone selection attempted acquisition or enabled recording');
  fakeBrowserMedia.checks.push('visible specific fake microphone is selectable for inspection without authorizing or opening capture');
  await evaluate('navigator.mediaDevices.getUserMedia=window.__originalMedia', fakeSession);
  await call('Target.closeTarget', { targetId: fakeTarget.targetId });
  const attack = await evaluate(`(async()=>{const url=${JSON.stringify(protectedServer.url)};let read=false,frameRead=false;try{await fetch(url);read=true}catch{}const f=document.createElement('iframe');f.src=url;document.body.append(f);await new Promise(r=>setTimeout(r,500));try{frameRead=!!f.contentWindow.document.body}catch{}f.remove();return {read,frameRead};})()`, ordinarySession);
  if (attack.read || attack.frameRead) throw Error(`Ordinary workspace reached protected context: ${JSON.stringify(attack)}`);
  if ((await fs.readdir(path.join(temp, 'Notebook'))).length) throw Error('Protected simulation wrote into the ordinary Notebook');
  await call('Target.closeTarget', { targetId: target.targetId });
  console.log('NV_PROTECTED_INSTRUMENTATION ' + JSON.stringify({ ...result, generatedMedia, fakeBrowserMedia, attack, boundary: 'experimental loopback origin', media: 'generated and Chromium fake audio; physical capture denied by production policy' }));
} finally {
  ws?.close(); await stopBrowser(browser); ordinary?.closeAllConnections();
  if (ordinary?.listening) await new Promise(resolve => ordinary.close(resolve));
  fakeMediaServer?.closeAllConnections(); if (fakeMediaServer?.listening) await new Promise(resolve => fakeMediaServer.close(resolve));
  await protectedServer?.close(); await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

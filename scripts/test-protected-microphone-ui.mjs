// Nodevision/scripts/test-protected-microphone-ui.mjs
// This browser fixture exercises actual protected controls in a launcher-owned browser with Chromium fake media.

import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { launchProtectedBrowser } from '../ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs';
import { encodeWav } from '../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { buildInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/ReleaseBuilder.mjs';

const seconds = Number(process.env.NODEVISION_UI_TEST_SECONDS || 1);
if (!Number.isSafeInteger(seconds) || seconds < 1 || seconds > 30) throw Error('UI test duration must be 1 to 30 seconds');
const rate = Number(process.env.NODEVISION_UI_TEST_RATE || 48000);
if (![44100, 48000].includes(rate)) throw Error('UI test rate must be 44100 or 48000 Hz');
const inputRate = Number(process.env.NODEVISION_UI_TEST_INPUT_RATE || 48000);
if (![44100, 48000].includes(inputRate)) throw Error('Fake input file rate must be 44100 or 48000 Hz');
const packaged = process.env.NODEVISION_TEST_PACKAGED === '1';
const capacityTest = process.env.NODEVISION_UI_TEST_CAPACITY === '1';
const mixTest = process.env.NODEVISION_UI_TEST_MIXDOWN === '1';
const singleChannel = process.env.NODEVISION_UI_TEST_SELECT_CHANNEL || '';
if (!['', 'left', 'right'].includes(singleChannel) || (mixTest && singleChannel)) throw Error('Choose either stereo averaging or one stereo channel.');
const channelConversion = mixTest ? 'stereo-average' : singleChannel ? `stereo-${singleChannel}` : 'none';
const longSource = process.env.NODEVISION_UI_TEST_LONG_SOURCE === '1';
const tracePath = process.env.NODEVISION_UI_TEST_TRACE_PATH;
if (tracePath && process.env.NODEVISION_UI_TEST_SPECTRAL_DIAGNOSTICS !== '1') throw Error('Trace capture requires synthetic spectral diagnostics.');
const zeroProbe = process.env.NODEVISION_UI_TEST_ZERO_PROBE === '1';
const timingProbe = process.env.NODEVISION_UI_TEST_TIMING_PROBE === '1';
if (zeroProbe && process.env.NODEVISION_UI_TEST_SPECTRAL_DIAGNOSTICS !== '1') throw Error('Synthetic zero-run probe requires spectral diagnostics.');
const contextHint = process.env.NODEVISION_UI_TEST_CONTEXT_HINT;
if (contextHint && !['interactive', 'balanced', 'playback', 'low'].includes(contextHint)) throw Error('Unsupported synthetic AudioContext latency hint.');
const silentSink = process.env.NODEVISION_UI_TEST_SILENT_SINK === '1';
const experimentalGraph = process.env.NODEVISION_UI_TEST_EXPERIMENTAL_GRAPH === '1';
const warmupMs = Number(process.env.NODEVISION_UI_TEST_WARMUP_MS || 0);
if (!Number.isSafeInteger(warmupMs) || warmupMs < 0 || warmupMs > 1000) throw Error('Synthetic warmup must be an integer from 0 to 1000 ms.');
const temp = await fs.mkdtemp('/tmp/nv-protected-mic-ui-');
let server, launch, socket, attacker;
try {
  const channels = [440, 880].map(frequency => Float32Array.from({ length: inputRate * (longSource ? Math.max(20, seconds + 20) : 1) }, (_, i) => 0.2 * Math.sin(2 * Math.PI * frequency * i / inputRate)));
  const inputBytes = new Uint8Array(encodeWav({ sampleRate: inputRate, channels })), inputView = new DataView(inputBytes.buffer), sourceMaxStep = [0, 0];
  for (let i = 1; i < channels[0].length; i++) for (let c = 0; c < 2; c++) sourceMaxStep[c] = Math.max(sourceMaxStep[c], Math.abs(inputView.getInt16(44 + (i * 2 + c) * 2, true) - inputView.getInt16(44 + ((i - 1) * 2 + c) * 2, true)) / 32768);
  if (sourceMaxStep.some((step, c) => step > .4 * Math.sin(Math.PI * [440, 880][c] / inputRate) + 2 / 32768)) throw Error('Generated input file is not a continuous two-tone fixture.');
  const input = path.join(temp, 'input.wav'); await fs.writeFile(input, inputBytes);
  const downloads = path.join(temp, 'downloads'), storage = path.join(temp, 'recordings'); await fs.mkdir(downloads); await fs.mkdir(storage, { mode: 0o700 });
  let launchBrowser = launchProtectedBrowser;
  if (packaged) { const release = path.join(temp, 'release'); await buildInstrumentationRelease(release); ({ launchProtectedBrowser: launchBrowser } = await import(pathToFileURL(path.join(release, 'ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs')))); }
  launch = await launchBrowser({ prebuilt: packaged, allowMicrophone: true, profileRoot: temp, recordingDirectory: storage, browserArguments: ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${input}${longSource ? '%noloop' : ''}`, '--remote-debugging-port=0', '--window-size=1200,1400'] });
  server = launch; let debugFile;
  for (let i = 0; i < 200 && !debugFile; i++) { try { debugFile = await fs.readFile(path.join(launch.profile, 'DevToolsActivePort'), 'utf8'); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
  if (!debugFile) throw Error('Chromium debugging endpoint did not start');
  const [port, debugPath] = debugFile.split('\n'), endpoint = `ws://127.0.0.1:${port}${debugPath}`;
  socket = new WebSocket(endpoint); await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Chromium debugging connection timed out')), 15000);
    socket.onopen = () => { clearTimeout(timer); resolve(); }; socket.onerror = () => { clearTimeout(timer); reject(Error('Chromium debugging connection failed')); };
  });
  let nextId = 0, traceComplete; const pending = new Map(), trackStops = [];
  const traceDone = tracePath ? new Promise(resolve => { traceComplete = resolve; }) : null;
  socket.onmessage = event => { const data = JSON.parse(event.data), item = pending.get(data.id); if (data.method === 'Tracing.tracingComplete') traceComplete?.(data.params.stream); if (data.method === 'Runtime.bindingCalled' && data.params.name === '__nvTrackStopped') trackStops.push(data.params.payload); if (item) { pending.delete(data.id); data.error ? item.reject(Error(data.error.message)) : item.resolve(data.result); } };
  socket.onclose = () => { for (const item of pending.values()) item.reject(Error('Chromium debugging connection closed')); pending.clear(); };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++nextId, timer = setTimeout(() => { pending.delete(id); reject(Error(`Chromium ${method} timed out`)); }, 30000);
    pending.set(id, { resolve(value) { clearTimeout(timer); resolve(value); }, reject(error) { clearTimeout(timer); reject(error); } });
    try { socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); }
    catch (error) { clearTimeout(timer); pending.delete(id); reject(error); }
  });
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
  if (process.env.NODEVISION_UI_TEST_APIS === '1') console.log('NV_SYNTHETIC_MEDIA_APIS ' + JSON.stringify(await evaluate('({processor:typeof MediaStreamTrackProcessor,audioData:typeof AudioData})')));
  if (contextHint || silentSink || experimentalGraph) await evaluate(`(()=>{const Original=window.AudioContext;window.__nvContextHints=[];window.AudioContext=class extends Original { constructor(options){super({...options,...${JSON.stringify({ ...(contextHint ? { latencyHint: contextHint === 'low' ? 0.003 : contextHint } : {}), ...(silentSink ? { sinkId: { type: 'none' } } : {}) })}});window.__nvContextHints.push({baseLatency:this.baseLatency,sampleRate:this.sampleRate,sinkId:this.sinkId,sinkType:this.sinkId?.type ?? null})} async resume(){await super.resume();window.__nvContextResumedAt=performance.now()} }})()`);
  if (experimentalGraph) await evaluate("(()=>{const Original=window.AudioWorkletNode;window.AudioWorkletNode=class extends Original { constructor(...args){super(...args);const post=this.port.postMessage.bind(this.port);this.port.postMessage=(value,...rest)=>{if(value?.type==='start'){window.__nvWorkletStartedAt=performance.now();if(window.__nvTraceMarkers)console.timeStamp('nv-experimental-capture-start')}return post(value,...rest)} } }})()");
  if (warmupMs) await evaluate(`(()=>{const Original=window.AudioWorkletNode;window.AudioWorkletNode=class extends Original { constructor(...args){super(...args);const post=this.port.postMessage.bind(this.port);this.port.postMessage=(value,...rest)=>{if(value?.type==='start'){setTimeout(()=>{try{if(window.__nvTraceMarkers)console.timeStamp('nv-test-actual-record-start');post(value,...rest)}catch{}},${warmupMs});return}return post(value,...rest)} } }})()`);
  await evaluate("window.__streams=[];window.__calls=0;const old=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async options=>{window.__calls++;const stream=await old(options);window.__streams.push(stream);if(window.__defer)await new Promise(resolve=>window.__releaseStream=resolve);return stream}");
  if (process.env.NODEVISION_UI_TEST_DIRECT_TRACK === '1') await evaluate(await fs.readFile(new URL('./fake-audio-track-probe.mjs', import.meta.url), 'utf8'));
  if (process.env.NODEVISION_UI_TEST_PARALLEL_MONITOR === '1') await evaluate(`(()=>{const prior=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async options=>{const stream=await prior(options);if(window.__calls!==2)return stream;const context=new AudioContext({sampleRate:${rate}});await context.audioWorklet.addModule(new URL('MicrophonePcmWorklet.js',location.href));const source=context.createMediaStreamSource(stream),node=new AudioWorkletNode(context,'nodevision-microphone-pcm',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],channelCount:2,channelCountMode:'explicit',channelInterpretation:'discrete',processorOptions:{channels:2,maxFrames:${rate * 4}}});const stats=window.__nvParallelStats={frames:0,jumps:[[],[]],last:[null,null]};window.__nvParallelPort=node.port;node.port.onmessage=event=>{const b=event.data;if(b?.type!=='batch')return;for(let c=0;c<2;c++)for(let i=0;i<b.channels[c].length;i++){const value=b.channels[c][i],last=stats.last[c];if(last!==null&&Math.abs(value-last)>.05&&stats.jumps[c].length<12)stats.jumps[c].push({frame:b.startFrame+i,delta:value-last});stats.last[c]=value}stats.frames=b.startFrame+b.channels[0].length};source.connect(node);node.connect(context.destination);await context.resume();node.port.postMessage({type:'start'});const track=stream.getAudioTracks()[0],stop=track.stop.bind(track);track.stop=()=>{stop();source.disconnect();node.disconnect();node.port.close();context.close().catch(()=>{})};return stream}})()`);
  await evaluate("document.getElementById('enroll').click()");
  check(await evaluate("!document.getElementById('enrollment-review').open && window.__calls===0"), 'synthetic enrollment cannot open media');
  await click('enroll'); await wait("document.getElementById('enrollment-review').open", 'Enrollment review did not open');
  await click('enroll-approve');
  await wait("window.__calls===1 && window.__streams[0]?.getTracks().every(t=>t.readyState==='ended') && [...document.getElementById('device-select').options].some(o=>o.value.startsWith('browser:')&&!o.disabled)", 'Enrollment did not finish');
  check(true, 'trusted enrollment stops its temporary stream and exposes a specific fake microphone');
  await evaluate(`(()=>{const s=document.getElementById('device-select');s.value=[...s.options].find(o=>o.value.startsWith('browser:')&&!o.disabled).value;s.dispatchEvent(new Event('change'));document.getElementById('new-channels').value='${mixTest || singleChannel ? 1 : 2}';document.getElementById('mic-channels').value='${mixTest ? 'stereo-mono' : singleChannel ? `stereo-${singleChannel}` : '2'}';document.getElementById('mic-rate').value='${rate}';document.getElementById('mic-duration').value=${capacityTest ? seconds : seconds + 3};document.getElementById('mic-silent-warmup').checked=${experimentalGraph}})()`);
  await click('new'); await evaluate("document.getElementById('destination-channel').value='2'"); await click('record');
  check(await evaluate("!document.getElementById('review').open && window.__calls===1 && document.getElementById('status').textContent.includes('Choose matching microphone')"), 'invalid microphone destination mapping is rejected before capture');
  await evaluate("document.getElementById('destination-channel').value='1'"); await click('record'); await wait("document.getElementById('review').open", 'Recording review did not open');
  check(await evaluate("document.getElementById('review-details').textContent.includes('input-1, input-2') && document.getElementById('review-details').textContent.includes('first destination channel 1') && window.__calls===1"), 'review identifies both input channels and the destination before capture');
  if (experimentalGraph) check(await evaluate("document.getElementById('review-details').textContent.includes('at least the first 100 ms discarded before recording') && document.getElementById('review-details').textContent.includes('underruns can occur after warmup') && document.getElementById('review-details').textContent.includes('continuity is not guaranteed')"), 'review explicitly discloses the experimental sink and discarded warmup');
  if (mixTest) check(await evaluate("document.getElementById('review-details').textContent.includes('(left + right) / 2') && document.getElementById('review-details').textContent.includes('1 channel(s)')"), 'review explicitly identifies stereo averaging into a mono WAV');
  if (singleChannel) check(await evaluate(`document.getElementById('review-details').textContent.includes('capture stereo, apply ${singleChannel === 'left' ? 'first' : 'second'} input channel only')`), 'review identifies the selected stereo input channel');
  await evaluate("document.getElementById('approve').click()");
  check(await evaluate("document.getElementById('review').open && window.__calls===1"), 'synthetic approval cannot start microphone capture');
  await click('deny'); await wait("document.getElementById('status').textContent==='Acquisition denied.'", 'Recording denial did not finish');
  check(await evaluate('window.__calls===1'), 'denied recording does not request browser capture');
  await click('record'); await wait("document.getElementById('review').open", 'Second recording review did not open');
  await click('cancel-review'); await wait("document.getElementById('status').textContent==='Acquisition review cancelled.'", 'Recording review cancellation did not finish');
  check(await evaluate('window.__calls===1'), 'cancelled review does not request browser capture');
  if (process.env.NODEVISION_UI_TEST_SPECTRAL_DIAGNOSTICS === '1') await evaluate(`(()=>{const d=Object.getOwnPropertyDescriptor(MessagePort.prototype,'onmessage');if(!d?.set)throw Error('MessagePort diagnostic hook unavailable');window.__nvInputTones=Array.from({length:2},()=>Array.from({length:2},()=>[0,0]));window.__nvInputChunks=Array.from({length:6},()=>Array.from({length:2},()=>Array.from({length:2},()=>[0,0])));window.__nvJumps=[[],[]];window.__nvLast=[null,null];window.__nvInputBlocks=[[],[]];Object.defineProperty(MessagePort.prototype,'onmessage',{...d,set(fn){return d.set.call(this,typeof fn!=='function'?fn:function(event){const b=event.data;if(event.currentTarget!==window.__nvParallelPort&&b?.type==='batch'&&b.channels?.length===2){for(let i=0;i<b.channels[0].length;i++){const frame=b.startFrame+i;for(let c=0;c<2;c++){const value=b.channels[c][i],last=window.__nvLast[c],block=Math.floor(frame/480);window.__nvInputBlocks[c][block]=(window.__nvInputBlocks[c][block]||0)+value*value;if(last!==null&&Math.abs(value-last)>.05&&window.__nvJumps[c].length<12){window.__nvJumps[c].push({frame,previous:last,current:value,delta:value-last});if(window.__nvTraceMarkers)console.timeStamp('nv-fake-jump-'+frame+'-ch'+c)}window.__nvLast[c]=value}if(frame<4096||frame>=28096)continue;for(let c=0;c<2;c++)for(let f=0;f<2;f++){const angle=2*Math.PI*[440,880][f]*frame/${rate},value=b.channels[c][i];window.__nvInputTones[c][f][0]+=value*Math.sin(angle);window.__nvInputTones[c][f][1]+=value*Math.cos(angle);const chunk=window.__nvInputChunks[Math.floor((frame-4096)/4000)][c][f];chunk[0]+=value*Math.sin(angle);chunk[1]+=value*Math.cos(angle)}}}return fn.call(this,event)})}})})()`);
  if (zeroProbe) await evaluate(await fs.readFile(new URL('./fake-audio-zero-probe.mjs', import.meta.url), 'utf8'));
  if (timingProbe) { await evaluate(`window.__nvCaptureRate=${rate}`); await evaluate(await fs.readFile(new URL('./fake-audio-timing-probe.mjs', import.meta.url), 'utf8')); }
  if (tracePath) { await evaluate('window.__nvTraceMarkers=true'); await call('Tracing.start', { categories: 'disabled-by-default-audio,disabled-by-default-mediastream,devtools.timeline,blink.console', transferMode: 'ReturnAsStream' }); }
  await click('record'); await wait("document.getElementById('review').open", 'Third recording review did not open');
  await click('approve');
  await wait("(()=>{const p=document.getElementById('live-waveform-info').textContent;return p.includes('channel 1 peak')&&p.includes('channel 2 peak')&&document.getElementById('status').textContent.startsWith('recording:')})()", 'Live fake-microphone preview did not update during capture');
  const firstPreview = await evaluate("Number(document.getElementById('live-waveform-info').textContent.match(/^(\\d+)/)[1])");
  await wait(`Number(document.getElementById('live-waveform-info').textContent.match(/^(\\d+)/)?.[1]||0)>${firstPreview}`, 'Live preview did not advance');
  check(await evaluate("(()=>{const p=document.getElementById('live-waveform-info').textContent;const a=[...p.matchAll(/peak ([0-9.]+)/g)].map(x=>Number(x[1]));return a.length===2&&a.every(x=>x>0)})()"), 'bounded live preview advances and reports activity on both fake microphone channels');
  check(await evaluate("(document.getElementById('live-waveform-info').textContent.match(/longest exact-zero run/g)||[]).length===2"), 'live preview reports exact-zero runs separately for both channels');
  check(await evaluate("document.body.textContent.includes('Chromium may insert zeros during a media-stream buffer underrun') && document.body.textContent.includes('can also be ordinary silence')"), 'preview explains browser underrun silence without classifying silence as a fault');
  if (capacityTest) await wait("document.getElementById('status').textContent.startsWith('review:')", 'Capacity-limited capture did not complete', (seconds + 20) * 1000);
  else await wait(`(()=>{const s=document.getElementById('status').textContent;const m=s.match(/^recording: (\\d+) frames/);return m && Number(m[1])>=${seconds * rate}})()`, 'Sustained capture did not reach target', (seconds + 20) * 1000);
  const configuration = await evaluate("document.getElementById('mic-configuration').textContent");
  check(/Browser track: 2 channel\(s\), \d+ Hz/.test(configuration) && configuration.includes(`AudioContext: ${rate} Hz`) && configuration.includes('worklet input: 2 channel(s)') && configuration.includes('hints, not guarantees'), `protected controls report actual track and worklet configuration and qualify capability hints: ${configuration}`);
  if (experimentalGraph) check(configuration.includes('no-output sink confirmed, at least 100 ms warmup'), 'protected controls report the confirmed no-output sink and warmup');
  if (!capacityTest) { await click('stop'); await wait("document.getElementById('status').textContent.startsWith('review:')", 'Stopped capture did not enter review'); }
  if (experimentalGraph) check(await evaluate("window.__nvContextHints[0]?.sinkType==='none' && window.__nvWorkletStartedAt-window.__nvContextResumedAt>=95"), 'experimental recording uses a verified no-output sink and delays its start');
  const captured = await evaluate("Number(document.getElementById('status').textContent.match(/^review: (\\d+) frames/)[1])");
  if (capacityTest) check(captured === seconds * rate, 'capacity-limited acquisition accepts exactly the configured frame count');
  check(captured >= seconds * rate && await evaluate("window.__calls===2 && window.__streams[1].getTracks().every(t=>t.readyState==='ended')"), 'production controls capture sustained PCM and stop fake tracks');
  await new Promise(resolve => setTimeout(resolve, 120)); const previewActivity = await evaluate("document.getElementById('live-waveform-info').textContent");
  const inputTones = process.env.NODEVISION_UI_TEST_SPECTRAL_DIAGNOSTICS === '1' ? await evaluate('({total:window.__nvInputTones,chunks:window.__nvInputChunks,jumps:window.__nvJumps,blockRms:window.__nvInputBlocks.map(c=>c.map(v=>Math.sqrt(v/480))),parallel:window.__nvParallelStats || null})') : null;
  if (zeroProbe) console.log('NV_SYNTHETIC_ZERO_RUNS ' + JSON.stringify(await evaluate('window.__nvZeroProbe')));
  if (timingProbe) console.log('NV_SYNTHETIC_BATCH_TIMING ' + JSON.stringify(await evaluate('window.__nvTimingProbe')));
  if (process.env.NODEVISION_UI_TEST_DIRECT_TRACK === '1') { await wait('window.__nvDirectTrackProbe?.finished', 'Synthetic direct-track observer did not finish'); console.log('NV_SYNTHETIC_DIRECT_TRACK ' + JSON.stringify(await evaluate('window.__nvDirectTrackProbe'))); }
  if (tracePath) {
    await call('Tracing.end'); const stream = await new Promise((resolve, reject) => { const timer = setTimeout(() => reject(Error('Synthetic audio trace timed out')), 10000); traceDone.then(value => { clearTimeout(timer); resolve(value); }); });
    if (!stream) throw Error('Synthetic audio trace stream is unavailable');
    let trace = ''; for (;;) { const part = await call('IO.read', { handle: stream }); trace += part.base64Encoded ? Buffer.from(part.data, 'base64').toString('utf8') : part.data; if (trace.length > 64 * 1024 * 1024) throw Error('Synthetic audio trace exceeds the test limit'); if (part.eof) break; }
    await call('IO.close', { handle: stream }); await fs.writeFile(tracePath, trace);
  }
  if (contextHint || silentSink || experimentalGraph) console.log('NV_SYNTHETIC_CONTEXT ' + JSON.stringify({ hint: contextHint || null, silentSink, warmupMs, experimentalGraph, contexts: await evaluate('window.__nvContextHints'), resumeToStartMs: experimentalGraph ? await evaluate('window.__nvWorkletStartedAt-window.__nvContextResumedAt') : null }));
  const written = Math.round(captured * 48000 / rate);
  await click('prepare-playback'); await evaluate("document.getElementById('playback').muted=true"); await click('play');
  await wait("document.getElementById('status').textContent==='Playing the staged segment in this window.'", 'Muted staged microphone playback did not start'); await click('pause');
  check(await evaluate("document.getElementById('document-info').textContent.includes('0 frames')"), 'staged microphone recording plays muted before Apply without changing the WAV');
  await click('apply'); await wait(`document.getElementById('document-info').textContent.includes('${written} frames')`, 'Apply did not update the WAV');
  await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads }); await evaluate('window.confirm=()=>true');
  await click('mic-manifest-export');
  const manifestPath = path.join(downloads, 'nodevision-microphone-wav-manifest.json'); let manifest;
  for (let i = 0; i < 200 && !manifest; i++) { try { manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8')); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  check(manifest?.kind === 'nodevision.microphone-wav-acquisition' && manifest.inputFrames === captured && manifest.requestedSampleRate === rate && manifest.actualTrack.channelCount === 2 && manifest.workletChannels === 2 && manifest.channelConversion === channelConversion, 'explicit microphone metadata preserves requested and actual settings and reviewed channel conversion');
  if (process.env.NV_MIC_TEST_HANDOFF_DIR) await fs.writeFile(path.join(process.env.NV_MIC_TEST_HANDOFF_DIR, 'source-manifest.json'), JSON.stringify(manifest), { flag: 'wx' });
  await click('undo'); check(await evaluate("document.getElementById('document-info').textContent.includes('0 frames')"), 'undo removes microphone recording');
  await click('mic-manifest-export'); check(await evaluate("document.getElementById('status').textContent.includes('No microphone metadata matches')"), 'microphone metadata cannot be exported for a different revision');
  await click('redo'); check(await evaluate(`document.getElementById('document-info').textContent.includes('${written} frames') && document.getElementById('mic-manifest-info').textContent.includes('metadata is available')`), 'redo restores microphone recording and revision-bound metadata');
  await click('private-save'); await wait("document.getElementById('status').textContent==='Private recording saved.' && document.getElementById('private-recordings').options.length===1", 'Microphone recording did not save privately');
  await evaluate('window.confirm=()=>true'); await click('new'); await click('private-open');
  await wait(`document.getElementById('document-info').textContent.includes('${written} frames') && document.getElementById('status').textContent==='Opened a private recording.'`, 'Microphone recording did not reopen privately');
  checks.push('microphone recording saves and reopens through the protected controls');
  await call('DOM.enable', {}, session); const metadataRoot = await call('DOM.getDocument', {}, session);
  const metadataInput = await call('DOM.querySelector', { nodeId: metadataRoot.root.nodeId, selector: '#mic-manifest-attach' }, session);
  const wrongMetadata = path.join(temp, 'wrong-microphone-manifest.json'); await fs.writeFile(wrongMetadata, JSON.stringify({ ...manifest, wavSha256: '0'.repeat(64) }));
  await call('DOM.setFileInputFiles', { nodeId: metadataInput.nodeId, files: [wrongMetadata] }, session);
  await wait("document.getElementById('status').textContent.includes('Microphone metadata does not match')", 'Mismatched microphone metadata was not rejected');
  await call('DOM.setFileInputFiles', { nodeId: metadataInput.nodeId, files: [manifestPath] }, session);
  await wait("document.getElementById('status').textContent.includes('Matching microphone metadata attached')", 'Microphone metadata did not reattach');
  check(await evaluate("document.getElementById('mic-manifest-info').textContent.includes('not authenticated')"), 'reopened WAV accepts only hash-matching microphone metadata and identifies it as unauthenticated');
  await click('prepare-playback'); await evaluate("document.getElementById('playback').muted=true"); await click('play');
  await wait("document.getElementById('status').textContent==='Playing the recording in this window.'", 'Muted playback did not start'); await click('pause');
  checks.push('protected recording plays with muted output');
  await call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await evaluate('window.confirm=()=>true'); await click('export');
  const exported = path.join(downloads, 'nodevision-recording.wav'); let bytes;
  for (let i = 0; i < 200 && !bytes; i++) { try { bytes = await fs.readFile(exported); } catch { await new Promise(resolve => setTimeout(resolve, 25)); } }
  const outputChannels = mixTest || singleChannel ? 1 : 2;
  check(Boolean(bytes) && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.readUInt16LE(22) === outputChannels && bytes.readUInt32LE(24) === 48000 && bytes.readUInt32LE(40) === written * outputChannels * 2 && bytes.subarray(44).some(value => value !== 0), 'explicit export contains nonzero PCM with the selected channel count and converted frame count');
  check(manifest.wavSha256 === createHash('sha256').update(bytes).digest('hex'), 'microphone metadata hash matches the independently exported WAV after save and reopen');
  if (process.env.NV_MIC_TEST_HANDOFF_DIR) await fs.writeFile(path.join(process.env.NV_MIC_TEST_HANDOFF_DIR, 'released.wav'), bytes, { flag: 'wx' });
  const start = Math.min(4096, Math.floor(written / 4)), sampleCount = Math.min(24000, written - start);
  const tones = Array.from({ length: outputChannels }, (_, channel) => [440, 880].map(frequency => {
    let sine = 0, cosine = 0; for (let i = 0; i < sampleCount; i++) { const sample = bytes.readInt16LE(44 + (start + i) * outputChannels * 2 + channel * 2); sine += sample * Math.sin(2 * Math.PI * frequency * i / 48000); cosine += sample * Math.cos(2 * Math.PI * frequency * i / 48000); } return Math.hypot(sine, cosine);
  }));
  if (mixTest && inputTones && rate === 48000) {
    const expected = [0, 1].map(f => 16384 * Math.hypot(inputTones.total[0][f][0] + inputTones.total[1][f][0], inputTones.total[0][f][1] + inputTones.total[1][f][1]));
    check(expected.every((value, i) => Math.abs(value - tones[0][i]) < 20000), `mono PCM spectra match equal averaging of worklet input: ${JSON.stringify({ expected, actual: tones[0] })}`);
  }
  // When worklet spectra are available, the exact input-to-output averaging
  // check above is authoritative. Fake capture can contain discontinuities,
  // making an equal-amplitude assumption about long-window tone bins invalid.
  check(mixTest ? tones[0][0] > 100000 && tones[0][1] > 100000 && (inputTones && rate === 48000 || tones[0][0] / tones[0][1] > .7 && tones[0][0] / tones[0][1] < 1.3) : singleChannel ? tones[0][singleChannel === 'left' ? 0 : 1] > tones[0][singleChannel === 'left' ? 1 : 0] * 2 : tones[0][0] > tones[0][1] * 2 && tones[1][1] > tones[1][0] * 2, mixTest ? `independent PCM inspection confirms both fake tones in the mono average: ${JSON.stringify(tones)}; ${previewActivity}; input tones ${JSON.stringify(inputTones)}` : singleChannel ? 'independent PCM inspection confirms the selected stereo input channel' : 'independent PCM inspection confirms stereo channel order and signal frequencies');
  await call('DOM.enable', {}, session); const root = await call('DOM.getDocument', {}, session);
  const file = await call('DOM.querySelector', { nodeId: root.root.nodeId, selector: '#open' }, session);
  await call('DOM.setFileInputFiles', { nodeId: file.nodeId, files: [exported] }, session);
  await wait("document.getElementById('status').textContent.includes('Opened an in-memory PCM16 WAV copy')", 'Exported WAV did not reopen');
  check(await evaluate(`document.getElementById('document-info').textContent.includes('${written} frames')`), 'explicitly selected exported copy reopens');
  const overwriteFrame = Math.floor(written / 2);
  await evaluate(`document.getElementById('placement').value='overwrite';document.getElementById('caret-frame').value='${overwriteFrame}';document.getElementById('caret-frame').dispatchEvent(new Event('change'))`);
  await click('record'); await wait("document.getElementById('review').open", 'Revocation review did not open');
  check(await evaluate(`document.getElementById('review-details').textContent.includes('overwrite from frame ${overwriteFrame}')`), 'microphone review identifies the selected overwrite caret'); await click('approve');
  await wait("(()=>{const m=document.getElementById('status').textContent.match(/^recording: (\\d+) frames/);return m && Number(m[1])>0})()", 'Revocation capture did not start');
  await click('revoke'); await wait("document.getElementById('status').textContent.includes('Acquisition revoked')", 'Revocation did not finish');
  check(await evaluate(`window.__calls===3 && window.__streams[2].getTracks().every(t=>t.readyState==='ended') && document.getElementById('document-info').textContent.includes('${written} frames')`), 'revocation stops fake tracks and discards pending samples');
  await evaluate("document.getElementById('placement').value='append'");
  if (experimentalGraph) await evaluate("window.__nativeTimeout=window.setTimeout;window.__holdWarmup=true;window.__warmupScheduled=false;window.__nvWorkletStartedAt=0;window.setTimeout=(fn,ms,...args)=>{if(window.__holdWarmup&&ms===100){window.__warmupScheduled=true;return window.__nativeTimeout(fn,5000,...args)}return window.__nativeTimeout(fn,ms,...args)}");
  await click('record'); await wait("document.getElementById('review').open", 'Discard review did not open'); await click('approve');
  if (experimentalGraph) await wait('window.__warmupScheduled===true', 'Experimental graph did not enter warmup');
  else await wait("(()=>{const m=document.getElementById('status').textContent.match(/^recording: (\\d+) frames/);return m && Number(m[1])>0})()", 'Discard capture did not start');
  await click('discard'); await wait("document.getElementById('status').textContent.includes('Recording discarded') && window.__streams[3].getTracks().every(t=>t.readyState==='ended')", 'Discard did not stop the track');
  if (experimentalGraph) { check(await evaluate('window.__nvWorkletStartedAt===0'), 'discard during experimental warmup stops the track before recording starts'); await evaluate('window.__holdWarmup=false;window.setTimeout=window.__nativeTimeout'); }
  check(await evaluate(`window.__calls===4 && document.getElementById('document-info').textContent.includes('${written} frames')`), 'discard stops fake tracks and preserves the committed document');
  await click('record'); await wait("document.getElementById('review').open", 'Device-loss review did not open'); await click('approve');
  await wait("(()=>{const m=document.getElementById('status').textContent.match(/^recording: (\\d+) frames/);return m && Number(m[1])>0})()", 'Device-loss capture did not start');
  await evaluate("navigator.mediaDevices.dispatchEvent(new Event('devicechange'))");
  await wait("window.__streams[4]?.getTracks().every(t=>t.readyState==='ended')", 'Device change did not stop the track');
  await wait("document.getElementById('status').textContent.includes('pending samples were discarded') || document.getElementById('status').textContent.startsWith('idle:')", 'Device-change cleanup did not complete');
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
  await wait("window.__calls===9 && window.__streams[7]?.getTracks().every(t=>t.readyState==='ended') && document.getElementById('status').textContent.startsWith('Discovery:') && [...document.getElementById('device-select').options].some(o=>o.value.startsWith('browser:')&&!o.disabled)", 'Closure-test enrollment did not finish');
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
  await click('record'); await wait("document.getElementById('review').open", 'Staged device-loss review did not open'); await click('approve');
  await wait("(()=>{const m=document.getElementById('status').textContent.match(/^recording: (\\d+) frames/);return m && Number(m[1])>0})()", 'Staged device-loss capture did not start');
  await click('stop'); await wait("document.getElementById('status').textContent.startsWith('review:')", 'Staged device-loss capture did not stop');
  await evaluate("navigator.mediaDevices.dispatchEvent(new Event('devicechange'));document.getElementById('apply').click()");
  await wait("document.getElementById('status').textContent.includes('pending samples were discarded')", 'Staged device-loss cleanup did not finish');
  check(await evaluate("document.getElementById('document-info').textContent.includes('0 frames')"), 'device change discards staged samples and prevents immediate Apply');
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
  const activeCapture = await evaluate("({noOpener:window.opener===null,tracks:window.__streams[10].getTracks().map(t=>t.readyState),status:document.getElementById('status').textContent})");
  check(activeCapture.noOpener && activeCapture.tracks.length > 0 && activeCapture.tracks.every(state => state === 'live'), `protected capture has no opener and remains active after the cross-origin probe (${JSON.stringify(activeCapture)})`);
  await call('Target.closeTarget', { targetId: target.targetId });
  for (let i = 0; i < 100 && !trackStops.includes('ended'); i++) await new Promise(resolve => setTimeout(resolve, 50));
  check(trackStops.includes('ended'), 'closing the protected window stops its active fake microphone track');
  console.log('NV_PROTECTED_MICROPHONE_UI ' + JSON.stringify({ checks, packaged, inputRate, sourceMaxStep, longSource, capturedFrames: captured, sampleRate: rate, wavFrames: written, wavRate: 48000, channels: outputChannels, mix: channelConversion, seconds: captured / rate, media: 'Chromium fake microphone', policy: 'launcher-owned protected server enabled for fake-media test', audibleOutput: 'not tested; playback muted' }));
} finally {
  socket?.close(); attacker?.closeAllConnections(); if (attacker?.listening) await new Promise(resolve => attacker.close(resolve)); await launch?.close(); await fs.rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
}

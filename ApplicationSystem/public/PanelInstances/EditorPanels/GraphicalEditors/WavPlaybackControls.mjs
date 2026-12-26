// Contextual playback for the owning WAV editor. Playback never edits its document.
import { createBrowserAudioOutputs } from '../../../DeviceManagement/BrowserAudioOutputs.mjs';
import { parseWavFormat } from '../../Common/Waveform/Wav/WavFormat.mjs';
import { sliceWavOutput, normalizedWavOutputRange } from '../../../DeviceManagement/WavOutputSamples.mjs';
import { prepareSignalOutput } from '../../../DeviceManagement/SignalOutputConversion.mjs';
import { resolveSignalPlaybackRegion } from '../../../DeviceManagement/SignalPlaybackRegion.mjs';
import { createSimulatedArbitraryOutput, simulatedArbitraryCapabilities } from '../../../DeviceManagement/SimulatedArbitraryOutput.mjs';
import { createBrowserUsbRecordingDiscovery } from '../../../DeviceManagement/BrowserUsbRecordingDiscovery.mjs';
import { classifyAfg3102Identity } from '../../../Instrumentation/TekAfg3102Capabilities.mjs';
import { createChannel } from '../../Common/Waveform/Channel.mjs';
import { createWaveformViewport } from '../../Common/Waveform/Viewport/Viewport.mjs';
import { createWavAfgSimulationControls } from './WavAfgSimulationControls.mjs';
import { confirmWorkspace } from '../../../ui/modals/WorkspaceDialog.mjs';

let activePlayback;

export function createWavPlaybackControls({ panel, audio, preview, snapshot, valid, scopeSource = () => null, close }) {
  const outputs = createBrowserAudioOutputs(), usb = createBrowserUsbRecordingDiscovery(), box = document.createElement('fieldset');
  box.dataset.wavPlayback = 'controls'; box.hidden = true;
  const legend = document.createElement('legend'); legend.textContent = 'Play Signal'; box.append(legend);
  const status = document.createElement('span'); status.dataset.wavPlayback = 'status'; status.setAttribute('role', 'status');
  const label = (title, control) => { const el = document.createElement('label'); el.style.cssText = 'display:inline-flex;gap:4px;align-items:center;margin:3px'; el.append(title + ' ', control); box.append(el); return control; };
  const button = (name, action) => { const el = document.createElement('button'); el.type = 'button'; el.textContent = name; el.dataset.wavPlayAction = action; box.append(el); return el; };
  const select = (field, values) => { const el = document.createElement('select'); el.dataset.wavPlayField = field; for (const [value, text] of values) el.add(new Option(text, value)); return el; };
  const device = label('Output device', select('device', [['', 'System default audio output']]));
  const refresh = button('Refresh outputs', 'refresh'), authorize = button('Authorize device', 'authorize');
  const identify = button('Identify instrument', 'identify'); identify.hidden = true;
  const inspect = button('Inspect configuration', 'inspect'); inspect.hidden = true;
  const instrumentInfo = document.createElement('p'); instrumentInfo.dataset.wavPlayback = 'instrument-info'; instrumentInfo.hidden = true; box.append(instrumentInfo);
  const outputChannels = label('Output channels', select('output-channels', [['system', 'System mapping']]));
  const channels = label('Source channels', select('channels', [['all', 'All channels']]));
  const region = label('Playback region', select('region', [['entire', 'Entire signal'], ['selection', 'Waveform selection'], ['custom', 'Custom interval']]));
  const number = (field, value) => { const el = document.createElement('input'); el.type = 'number'; el.min = '0'; el.step = 'any'; el.value = value; el.dataset.wavPlayField = field; el.style.width = '7em'; return el; };
  const start = label('Start time (s)', number('start', '0')), end = label('End time (s)', number('end', '0'));
  const repeat = document.createElement('input'); repeat.type = 'checkbox'; repeat.dataset.wavPlayField = 'repeat'; label('Repeat', repeat);
  const volume = number('volume', '0.25'); volume.type = 'range'; volume.max = '1'; volume.step = '0.01'; label('Volume', volume);
  const mute = document.createElement('input'); mute.type = 'checkbox'; mute.dataset.wavPlayField = 'mute'; label('Mute', mute);
  const play = button('Play', 'play'), pause = button('Pause', 'pause'), stop = button('Stop', 'stop'), closeButton = button('Close controls', 'close');
  const help = document.createElement('p'); help.textContent = 'Shift-drag across the waveform to select a playback region. Playback does not change the WAV.'; box.append(help, status); panel.append(box);
  const generatorArea = document.createElement('section'); generatorArea.dataset.wavPlayback = 'generator'; generatorArea.hidden = true;
  const heading = document.createElement('strong'); heading.textContent = 'Simulated arbitrary generator — no physical output'; generatorArea.append(heading);
  const capabilityInfo = document.createElement('p'); capabilityInfo.textContent = 'Nodevision simulated model · CH1 arbitrary waveform · up to 100,000 samples · 1–1,000,000 samples/s · 14-bit · −5 to +5 V · high-impedance load · continuous mode.'; generatorArea.append(capabilityInfo);
  const generatorLabel = (text, control) => { const el = document.createElement('label'); el.style.cssText = 'display:inline-flex;gap:4px;align-items:center;margin:3px'; el.append(text + ' ', control); generatorArea.append(el); return control; };
  const generatorButton = (text, action) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.dataset.wavPlayAction = action; generatorArea.append(b); return b; };
  generatorLabel('Generator channel', select('generator-channel', [['ch1','CH1']]));
  const rate = generatorLabel('Output sample rate (Hz)', number('generator-rate', '48000'));
  const amplitude = generatorLabel('Amplitude (V peak-to-peak)', number('generator-vpp', '1'));
  const offset = generatorLabel('DC offset (V)', number('generator-offset', '0')); offset.removeAttribute('min');
  generatorLabel('Load', select('generator-load', [['high impedance','High impedance']]));
  generatorLabel('Output mode', select('generator-mode', [['continuous','Continuous']]));
  const resample = document.createElement('input'); resample.type = 'checkbox'; resample.dataset.wavPlayField = 'resample'; generatorLabel('Allow resampling', resample);
  const advanced = document.createElement('details'), advancedTitle = document.createElement('summary'); advancedTitle.textContent = 'Advanced conversion'; advanced.append(advancedTitle, resample.closest('label')); generatorArea.append(advanced);
  const previewButton = generatorButton('Preview output', 'generator-preview'), upload = generatorButton('Configure / Upload', 'generator-upload'), enable = generatorButton('Enable output', 'generator-enable'), disable = generatorButton('Disable output', 'generator-disable');
  const generatorInfo = document.createElement('p'); generatorInfo.dataset.wavPlayback = 'generator-info'; generatorInfo.textContent = 'Preview the proposed voltage and timing before configuration.'; generatorArea.append(generatorInfo); box.insertBefore(generatorArea, help);
  const graph = document.createElement('section'); graph.dataset.wavPlayback = 'generator-graph'; graph.hidden = true; panel.append(graph);
  let generator, proposal, proposalRevision, proposalGeneration, graphViewport, generatorTimer, identification, identified;
  let disposed = false, timer, active = false, range, revision, generation = 0, objectUrl, originalSource, paused = false;
  audio.volume = .25;
  const show = text => { if (!disposed) status.textContent = text; };
  const afgSimulation = createWavAfgSimulationControls({ panel, box, snapshot, valid, selectedRange, scopeSource, scopeRange: source => resolveSignalPlaybackRegion({mode:region.value,duration:source.count/source.sampleRate,selection:null,start:start.value,end:end.value}), channels, show });
  const sync = () => { pause.disabled = !active; pause.textContent = paused ? 'Resume' : 'Pause'; stop.disabled = !active; disable.disabled = !generator?.enabled; enable.disabled = !proposal || proposalGeneration !== generation || !generator || !['configured','disabled'].includes(generator.state) || generator.enabled; upload.disabled = !proposal || Boolean(generator?.enabled); for (const control of [device, channels, region, start, end, rate, amplitude, offset, resample, previewButton]) control.disabled = Boolean(generator?.enabled); };
  const cleanupSource = () => {
    if (!objectUrl) return;
    if (audio.getAttribute('src') === objectUrl) { if (originalSource === null) audio.removeAttribute('src'); else audio.setAttribute('src', originalSource); audio.load(); }
    URL.revokeObjectURL(objectUrl); objectUrl = undefined; originalSource = undefined;
  };
  function stopPlayback(message = 'Stopped.') {
    generation++; active = false; paused = false; clearInterval(timer); timer = undefined;
    if (activePlayback === stopPlayback) activePlayback = undefined;
    audio.pause(); audio.loop = false; preview?.setPlaybackCursor(null); cleanupSource(); sync(); if (message) show(message);
  }
  const invalidated = event => { if (active && device.value && event?.device?.descriptor?.identity?.runtimeId === device.value && (event.type === 'device.deregistered' || event.device.state.availability !== 'available')) stopPlayback('Selected audio output disconnected. Playback stopped; refresh outputs.'); };
  const unsubscribe = outputs.subscribe(invalidated);
  const deviceChanged = () => { if (active) stopPlayback('Audio devices changed. Playback stopped; refresh and select the output again.'); };
  navigator.mediaDevices?.addEventListener?.('devicechange', deviceChanged);
  const waveform = panel.querySelector('canvas');
  const selectionChanged = () => { generation++; afgSimulation.invalidate(); if (active && region.value === 'selection') stopPlayback('Waveform selection changed. Playback stopped.'); if (!generator?.enabled) clearProposal(); };
  waveform?.addEventListener('nv-waveform-selection-changed', selectionChanged);
  async function refreshOutputs() {
    const selected = device.value; identification?.abort(); identification = null; identified = null; identify.disabled = false; inspect.hidden = true;
    const results = await Promise.allSettled([outputs.refresh(), usb.refresh()]); if (disposed) return;
    if (results[0].status === 'rejected') throw results[0].reason;
    const audioGroup = document.createElement('optgroup'); audioGroup.label = 'Audio outputs'; audioGroup.append(new Option('System default audio output', ''));
    for (const item of outputs.list()) { const option = new Option(item.name, item.id); option.disabled = !outputs.selectionSupported; audioGroup.append(option); }
    const usbGroup = document.createElement('optgroup'); usbGroup.label = 'USB instruments (identify to classify)';
    for (const item of usb.catalog.list()) usbGroup.append(new Option(item.name, item.id));
    const simulationGroup = document.createElement('optgroup'); simulationGroup.label = 'Virtual outputs'; simulationGroup.append(new Option('Simulated Tektronix AFG3102', 'simulated:afg3102'),new Option('Simulated arbitrary waveform generator', 'simulated:awg')); device.replaceChildren(audioGroup, usbGroup, simulationGroup);
    if (selected && [...device.options].some(option => option.value === selected)) device.value = selected;
    else if (selected) { if (active) stopPlayback('Selected audio output is unavailable.'); device.value = ''; }
    instrumentInfo.textContent = ''; generatorMode();
    if (results[1].status === 'rejected') show(`Audio outputs refreshed; USB instrument discovery unavailable: ${results[1].reason?.message || 'service error'}`);
    else if (usb.status) show(usb.status);
    else if (!selected) show(outputs.selectionSupported ? 'Choose an output and press Play.' : 'System default playback is available. This browser or workspace does not allow choosing another output.');
  }
  function selectedRange(current) {
    const duration = current.format.frames / current.format.sampleRate;
    return resolveSignalPlaybackRegion({ mode:region.value, duration, selection:preview?.selection(), start:start.value, end:end.value });
  }
  async function begin() {
    const mine = ++generation;
    try {
      const current = snapshot(), duration = current.format.frames / current.format.sampleRate;
      if (!duration) throw Error('The WAV contains no samples.');
      const selected = selectedRange(current);
      if (current.measurement && !await confirmWorkspace('This WAV contains an oscilloscope measurement. Audition sends its normalized WAV samples through the browser audio pipeline, which may resample them for the output device. It does not reproduce calibrated voltage or measurement timing. Continue?', { title:'Audition measurement', confirmText:'Audition' })) return;
      if (disposed || mine !== generation || !valid(current.revision)) throw Error('The WAV editor or selected output changed.');
      if (activePlayback && activePlayback !== stopPlayback) activePlayback('Another WAV playback started.');
      activePlayback = stopPlayback;
      audio.pause(); cleanupSource();
      const first = Math.round(selected.start * current.format.sampleRate), last = Math.min(current.format.frames, Math.round(selected.end * current.format.sampleRate));
      if (first >= last) throw Error('The playback interval contains no samples.');
      const channel = channels.value === 'all' ? null : Number(channels.value);
      if (channel !== null || first !== 0 || last !== current.format.frames) { originalSource = audio.getAttribute('src'); objectUrl = URL.createObjectURL(new Blob([sliceWavOutput(current.bytes, { channel, first, last })], { type: 'audio/wav' })); audio.src = objectUrl; }
      if (device.value && !outputs.selectionSupported) throw Error('This browser supports only the system default output.');
      if (outputs.selectionSupported) await outputs.setSink(audio, device.value);
      if (disposed || mine !== generation || !valid(current.revision)) throw Error('The WAV editor or selected output changed.');
      range = { start:first / current.format.sampleRate, end:last / current.format.sampleRate }; revision = current.revision;
      if (audio.readyState === 0) await new Promise((resolve, reject) => { const timer = setTimeout(() => { cleanup(); reject(Error('Audio did not load.')); }, 10000); const cleanup = () => { clearTimeout(timer); audio.removeEventListener('loadedmetadata', loaded); audio.removeEventListener('error', failed); }; const loaded = () => { cleanup(); resolve(); }, failed = () => { cleanup(); reject(Error('Audio could not be decoded.')); }; audio.addEventListener('loadedmetadata', loaded); audio.addEventListener('error', failed); audio.load(); });
      if (disposed || mine !== generation || !valid(revision)) throw Error('The WAV changed before playback.');
      audio.currentTime = 0; audio.loop = repeat.checked; await audio.play();
      if (disposed || mine !== generation || !valid(revision)) throw Error('The WAV changed before playback.');
      active = true; paused = false; sync(); show('Playing.');
      timer = setInterval(() => {
        if (!valid(revision)) return stopPlayback('The WAV or editor changed. Playback stopped.');
        preview?.setPlaybackCursor(range.start + audio.currentTime);
        if (audio.ended) stopPlayback('Playback finished.');
      }, 25);
    } catch (error) { if (mine === generation && !disposed) { stopPlayback(); show(error?.message || 'Playback failed.'); } }
  }
  refresh.addEventListener('click', () => { void refreshOutputs().catch(error => show(error.message)); });
  authorize.addEventListener('click', event => { void outputs.authorize(event).then(refreshOutputs).catch(error => show(error.message)); });
  identify.addEventListener('click', event => {
    const item = usb.catalog.list().find(entry => entry.id === device.value);
    if (!event.isTrusted || !item || identification) return;
    const controller = new AbortController(); identification = controller; identified = null; afgSimulation.setVisible(false); identify.disabled = true; inspect.hidden = true; instrumentInfo.textContent = '';
    // identify opens the independent review synchronously in the click handler.
    void usb.identify(item.id, item.instanceId, { signal: controller.signal, onStatus: show }).then(result => {
      if (disposed || controller.signal.aborted || device.value !== item.id) return;
      instrumentInfo.textContent = `${result.manufacturer} ${result.model} · serial ${result.serialNumber} · firmware ${result.firmware} · ${result.connection} · ${result.communicationStatus} ${result.adapterCompatibility}${classifyAfg3102Identity(result) ? ' Documented characteristics: CH1 and CH2; 2–131,072 points; 14-bit; shared edit memory.' : ''}`;
      identified = result; inspect.hidden = !classifyAfg3102Identity(result);
      if(classifyAfg3102Identity(result) && /^[a-f0-9]{48}$/.test(result.reviewSessionId || '')) { if(channels.value==='all')channels.value='0'; afgSimulation.setVisible(true,{id:item.id,instanceId:item.instanceId,identificationId:result.reviewSessionId}); }
      show('Identification complete.');
    }).catch(error => { if (!disposed && !controller.signal.aborted) show(error.message); }).finally(() => { if (identification === controller) { identification = null; identify.disabled = false; } });
  });
  inspect.addEventListener('click', event => {
    const item = usb.catalog.list().find(entry => entry.id === device.value), previous = identified;
    if (!event.isTrusted || !item || !classifyAfg3102Identity(previous) || identification) return;
    const controller = new AbortController(); identification = controller; identify.disabled = true; inspect.disabled = true;
    void usb.inspectAfg(item.id, item.instanceId, { signal:controller.signal, onStatus:show }).then(result => {
      if (disposed || controller.signal.aborted || device.value !== item.id) return;
      if (!result?.identity || !['manufacturer','model','serialNumber','firmware'].every(key => result.identity[key] === previous[key]) || !Array.isArray(result.channels) || result.channels.length !== 2) throw Error('Instrument identity changed; refresh and identify the device again.');
      instrumentInfo.textContent = `${previous.manufacturer} ${previous.model} · serial ${previous.serialNumber} · firmware ${previous.firmware}. ` + result.channels.map(ch => `${ch.channel}: output ${ch.enabled ? 'ON' : 'OFF'}, ${ch.shape}, ${ch.frequencyHz} Hz, ${ch.amplitude} ${ch.amplitudeUnit}, offset ${ch.offsetV} V, load ${ch.load === 9.9e37 ? 'high impedance' : `${ch.load} Ω`}`).join(' · ') + '. Inspection did not change settings.';
      show('Configuration inspected; no settings changed.');
    }).catch(error => { if (!disposed && !controller.signal.aborted) show(error.message); }).finally(() => { if (identification === controller) { identification = null; identify.disabled = false; inspect.disabled = false; } });
  });
  function clearProposal() { proposal = null; proposalRevision = null; graphViewport?.dispose(); graphViewport = null; graph.replaceChildren(); graph.hidden = true; sync(); }
  function generatorMode() {
    const simulated = device.value === 'simulated:awg';
    const afg = device.value === 'simulated:afg3102'; afgSimulation.setVisible(afg);
    const physical = device.value.startsWith('usbtmc-');
    generatorArea.hidden = !simulated;
    identify.hidden = !physical; inspect.hidden = !physical || !classifyAfg3102Identity(identified); instrumentInfo.hidden = !physical;
    for (const control of [authorize, play, pause, stop]) control.hidden = simulated || physical || afg;
    for (const control of [outputChannels, volume, mute, repeat]) control.closest('label').hidden = simulated || physical || afg;
    if (simulated) { generator ||= createSimulatedArbitraryOutput(); if (channels.value === 'all') channels.value = '0'; try { rate.value = String(snapshot().format.sampleRate); } catch {} show('Simulated generator selected. Choose a source channel and preview the proposed signal.'); }
    else if (afg) { clearProposal(); if (channels.value === 'all') channels.value='0'; show('Simulated AFG3102 selected. Choose a source interval and preview output.'); }
    else if (physical) { clearProposal(); const item = usb.catalog.list().find(entry => entry.id === device.value); instrumentInfo.textContent = item?.diagnostic || ''; show('USB instrument selected. Identify it to determine its model; no output will be enabled.'); }
    else { clearProposal(); show('Choose an audio output and press Play.'); }
    sync();
  }
  device.addEventListener('change', () => { if (generator?.enabled) { device.value = 'simulated:awg'; show('Disable the simulated output before changing devices.'); return; } identification?.abort(); identification = null; identified = null; identify.disabled = false; inspect.disabled = false; if (active) stopPlayback('Output changed. Press Play to start on the selected device.'); generation++; clearProposal(); generatorMode(); });
  for (const field of [channels, region, start, end, rate, amplitude, offset, resample]) field.addEventListener('change', () => { generation++; afgSimulation.invalidate(); if (active) stopPlayback('Playback settings changed. Press Play to use them.'); if (generator?.enabled) { show('Disable the simulated output before configuring another waveform.'); return; } clearProposal(); });
  previewButton.addEventListener('click', () => {
    try {
      if (generator?.enabled) throw Error('Disable the simulated output before previewing a new signal.');
      const current = snapshot(), f = parseWavFormat(current.bytes), selected = selectedRange(current), channel = channels.value === 'all' ? 0 : Number(channels.value);
      if (channel < 0 || channel >= f.channels) throw Error('Select a WAV channel.');
      const first = Math.round(selected.start * f.rate), last = Math.min(f.frames, Math.round(selected.end * f.rate));
      if (last <= first || last - first > 4000000 || Math.round((last-first) * Number(rate.value) / f.rate) > simulatedArbitraryCapabilities.maxSamples) throw Error('The selected interval exceeds the simulated generator memory; choose a shorter interval.');
      const values = normalizedWavOutputRange(current.bytes, channel, first, last);
      const p = prepareSignalOutput({ samples:values, sourceRate:f.rate, sampleRate:Number(rate.value), vpp:Number(amplitude.value), offset:Number(offset.value), allowResample:resample.checked, capabilities:simulatedArbitraryCapabilities });
      clearProposal(); proposal = p; proposalRevision = current.revision; proposalGeneration = generation;
      generatorInfo.textContent = `Simulated generator CH1 · ${current.id}, revision ${current.revision}, WAV channel ${channel + 1} · ${p.samples} samples · ${p.sampleRate} Hz · ${p.duration} s · continuous repetition ${p.repetitionHz} Hz · high impedance load · ${p.min} to ${p.max} V (${p.peakToPeak} V peak-to-peak) · offset ${p.offset} V · 14-bit quantization step ${p.quantizationStep} V${p.resampled ? (p.sampleRate < p.sourceRate ? ' · resampled with an anti-alias filter' : ' · linearly resampled') : ''}. No clipping or normalization.`;
      const title = document.createElement('h3'); title.textContent = 'Simulated output preview (V versus seconds)'; const canvas = document.createElement('canvas'); canvas.setAttribute('aria-label','Simulated generator voltage waveform'); graph.append(title,canvas); graph.hidden = false;
      const channelView = createChannel({ id:'simulated-output', name:'Simulated CH1', samples:p.quantized, timing:{rate:p.sampleRate}, calibration:{unit:'V'} });
      graphViewport = createWaveformViewport({ canvas, host:graph, channel:channelView }); sync();
    } catch (error) { clearProposal(); show(error.message); }
  });
  upload.addEventListener('click', async event => {
    try {
      if (!event.isTrusted || !proposal || !valid(proposalRevision) || proposalGeneration !== generation) throw Error('Preview the current WAV and settings first.');
      const approved = proposal, currentGeneration = generation;
      if (!await confirmWorkspace(`Configure and upload to the simulated generator? Output stays disabled.\n${generatorInfo.textContent}`, { title:'Review simulated output', confirmText:'Configure and upload' })) return;
      if (disposed || proposal !== approved || currentGeneration !== generation || !valid(proposalRevision)) throw Error('The WAV or settings changed during review.');
      generator.configureApproved(approved); show('Simulated waveform uploaded; output is disabled.'); sync();
    } catch (error) { show(error.message); }
  });
  enable.addEventListener('click', async event => {
    try {
      if (!event.isTrusted || !proposal || !valid(proposalRevision) || proposalGeneration !== generation) throw Error('Preview and configure the current WAV first.');
      const approved = proposal, currentGeneration = generation;
      if (!await confirmWorkspace(`Enable simulated CH1? No physical output will be energized.\n${generatorInfo.textContent}`, { title:'Enable simulated output', confirmText:'Enable output' })) return;
      if (disposed || proposal !== approved || currentGeneration !== generation || !valid(proposalRevision)) throw Error('The WAV or settings changed during review.');
      generator.enableApproved(); show('Simulated output enabled.'); sync();
      clearInterval(generatorTimer); generatorTimer = setInterval(() => { if (!valid(proposalRevision) || proposalGeneration !== generation) { try { generator.disable(); show('The WAV or editor changed; simulated output was disabled.'); } catch (error) { show(error.message); } clearInterval(generatorTimer); generatorTimer = undefined; sync(); } }, 100);
    } catch (error) { show(error.message); }
  });
  disable.addEventListener('click', () => { try { generator?.disable(); clearInterval(generatorTimer); generatorTimer = undefined; show('Simulated output disabled and verified.'); sync(); } catch (error) { show(error.message); } });
  volume.addEventListener('input', () => { audio.volume = Number(volume.value); }); mute.addEventListener('change', () => { audio.muted = mute.checked; });
  repeat.addEventListener('change', () => { if (active) audio.loop = repeat.checked; });
  play.addEventListener('click', () => { if (active) stopPlayback(); void begin(); });
  pause.addEventListener('click', () => { if (!active) return; if (paused) { const mine = generation; void audio.play().then(() => { if (disposed || mine !== generation || !active) return; paused = false; sync(); show('Playing.'); }).catch(error => { if (!disposed && mine === generation) stopPlayback(error.message); }); } else { audio.pause(); paused = true; sync(); show('Paused.'); } });
  stop.addEventListener('click', () => stopPlayback()); closeButton.addEventListener('click', () => { stopPlayback(); void close(); });
  sync();
  return Object.freeze({
    prepare() { const info = snapshot(); channels.replaceChildren(new Option('All channels', 'all')); for (let i = 0; i < info.format.channels; i++) channels.add(new Option(`Channel ${i + 1}`, String(i))); end.value = String(info.format.frames / info.format.sampleRate); authorize.disabled = !outputs.authorizationSupported; void refreshOutputs().catch(error => show(error.message)); },
    mount(host) { box.hidden = false; host.append(box); return () => { afgSimulation.setVisible(false); stopPlayback(); let keepVisible = false; if (generator?.enabled) { try { generator.disable(); show('Simulated output disabled because playback controls were closed.'); } catch (error) { keepVisible = true; show(error.message); } clearInterval(generatorTimer); generatorTimer = undefined; } generation++; clearProposal(); if (!disposed) { box.hidden = !keepVisible; panel.append(box); } }; },
    stop() { afgSimulation.invalidate(); stopPlayback(); },
    dispose() { if (disposed) return; identification?.abort(); afgSimulation.dispose(); stopPlayback(); clearInterval(generatorTimer); generator?.dispose(); graphViewport?.dispose(); graph.remove(); disposed = true; unsubscribe(); waveform?.removeEventListener('nv-waveform-selection-changed', selectionChanged); navigator.mediaDevices?.removeEventListener?.('devicechange', deviceChanged); outputs.dispose(); usb.dispose(); box.remove(); }
  });
}

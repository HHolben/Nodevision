// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavRecordingControls.mjs
// This module creates explicitly simulated WAV recording controls and reports user actions to the owning editor controller.
import { createLiveRecordingPreview } from '/PanelInstances/Common/Waveform/Wav/LiveRecordingPreview.mjs';

export function createWavRecordingControls(panel, recordButton, actions, selection, environment) {
  const box = document.createElement('fieldset'); box.hidden = true; box.dataset.wavRecording = 'controls';
  const legend = document.createElement('legend'); legend.textContent = 'Record or import a segment'; box.appendChild(legend);
  const fields = {};
  function field(key, label, type, value, choices) {
    const wrap = document.createElement('label'); wrap.textContent = `${label} `;
    const input = document.createElement(choices ? 'select' : 'input'); input.dataset.wavField = key;
    if (choices) for (const [v, text] of choices) { const option = document.createElement('option'); option.value = v; option.textContent = text; input.appendChild(option); }
    else { input.type = type; input.step = 'any'; }
    input.value = value; wrap.appendChild(input); box.appendChild(wrap); fields[key] = input;
  }
  field('source', 'Input device', '', 'generator', selection.sources().map(source => [source.id, source.name]));
  const refreshUsb = document.createElement('button'); refreshUsb.type = 'button'; refreshUsb.dataset.wavAction = 'refresh-usb'; refreshUsb.textContent = 'Refresh USB inputs'; box.appendChild(refreshUsb);
  const usbLabel = document.createElement('label'); usbLabel.textContent = 'Discovered USBTMC instrument ';
  const usbSelect = document.createElement('select'); usbSelect.dataset.wavField = 'usb-candidate'; usbLabel.appendChild(usbSelect); box.appendChild(usbLabel);
  const enrollUsb = document.createElement('button'); enrollUsb.type = 'button'; enrollUsb.dataset.wavAction = 'enroll-usb'; enrollUsb.textContent = 'Review selected USB device'; box.appendChild(enrollUsb);
  field('inputChannel', 'Input channels', '', '0', [['0', 'Signal output']]);
  field('shape', 'Signal shape', '', 'sine', [['sine', 'Simulated sine'], ['square', 'Simulated square'], ['silence', 'Simulated silence'], ['constant', 'Simulated constant']]);
  field('frequency', 'Frequency (Hz)', 'number', '440'); field('amplitude', 'Amplitude', 'number', '0.5');
  field('rate', 'Requested source sample rate (Hz)', 'number', '48000'); fields.channels = { value: '1', disabled: false };
  field('scopeScale', 'Scope ± full scale (V)', 'number', '1');
  field('scopeRateMode', 'Scope rate conversion', '', 'preserve', [['preserve', 'Preserve source timing'], ['resample', 'Resample to WAV rate']]);
  field('duration', 'Duration (seconds)', 'number', '1');
  field('mode', 'Mode', '', 'overwrite', [['overwrite', 'Overwrite at caret'], ['append', 'Append']]);
  field('start', 'Caret / start (seconds)', 'number', '0'); field('destination', 'First destination channel', 'number', '1');
  const scopeInfo = document.createElement('p'); scopeInfo.textContent = 'Synthetic scope calibration: the selected amplitude is the gain in volts, offset is 0 V, and CH2 has a 90° phase shift. Both channels share one simulated acquisition. Values outside the chosen full scale are rejected; resampling is explicit.'; box.append(scopeInfo);
  const info = document.createElement('div'); info.dataset.wavRecording = 'status'; info.textContent = 'Choose simulated settings and start.'; box.appendChild(info);
  const deviceStatus = document.createElement('p'); deviceStatus.dataset.wavRecording = 'device-status'; box.appendChild(deviceStatus);
  const liveCanvas = document.createElement('canvas'), liveInfo = document.createElement('div');
  liveCanvas.width = 360; liveCanvas.height = 80; liveCanvas.setAttribute('aria-label', 'Recording waveform preview'); liveInfo.dataset.wavRecording = 'preview'; box.append(liveCanvas, liveInfo);
  const live = createLiveRecordingPreview(document, { canvas: liveCanvas, info: liveInfo }); let liveToken;
  live.clear();
  const buttons = {};
  for (const [id, text] of [['start', 'Start simulated recording'], ['stop', 'Stop'], ['apply', 'Apply recording'], ['cancel', 'Discard recording'], ['undo', 'Undo recording'], ['redo', 'Redo recording'], ['close', 'Close controls']]) {
    const button = document.createElement('button'); button.type = 'button'; button.dataset.wavAction = id; button.textContent = text; button.addEventListener('click', () => actions[id](fields)); box.appendChild(button); buttons[id] = button;
  }
  const importHelp = document.createElement('p'); importHelp.textContent = 'To use a protected recording, export a WAV from the protected instrumentation window and select it below. Select its matching microphone or scope manifest first if available. Physical recording requires an authorized protected session; this editor records simulated inputs.'; box.appendChild(importHelp);
  const importLabel = document.createElement('label'); importLabel.textContent = 'Import an explicitly exported PCM16 WAV segment ';
  const importInput = document.createElement('input'); importInput.type = 'file'; importInput.accept = 'audio/wav,.wav'; importInput.dataset.wavAction = 'import';
  importInput.addEventListener('change', event => actions.import(event, fields)); importLabel.appendChild(importInput);
  const metadataLabel = document.createElement('label'); metadataLabel.textContent = 'Optional matching acquisition manifest (select before WAV) ';
  const metadataInput = document.createElement('input'); metadataInput.type = 'file'; metadataInput.accept = 'application/json,.json'; metadataInput.dataset.wavAction = 'import-manifest-file'; metadataLabel.appendChild(metadataInput); box.appendChild(metadataLabel); box.appendChild(importLabel); fields.manifest = metadataInput;
  const metadataExport = document.createElement('button'); metadataExport.type = 'button'; metadataExport.textContent = 'Export acquisition manifest…'; metadataExport.dataset.wavAction = 'import-manifest-export'; metadataExport.addEventListener('click', event => actions.exportManifest(event)); box.appendChild(metadataExport);
  const attachLabel = document.createElement('label'); attachLabel.textContent = 'Attach matching acquisition manifest for this WAV (contents not authenticated) ';
  const attachInput = document.createElement('input'); attachInput.type = 'file'; attachInput.accept = 'application/json,.json'; attachInput.dataset.wavAction = 'import-manifest-attach'; attachInput.addEventListener('change', event => actions.attachManifest(event)); attachLabel.appendChild(attachInput); box.appendChild(attachLabel);
  const manifestStatus = document.createElement('div'); manifestStatus.dataset.wavRecording = 'manifest-status'; box.appendChild(manifestStatus);
  panel.appendChild(box);
  let state = 'idle', lastSource, refreshing = false, disposed = false;
  refreshUsb.addEventListener('click', async () => {
    if (disposed || refreshing || state !== 'idle') return;
    refreshing = true; refreshUsb.disabled = enrollUsb.disabled = usbSelect.disabled = buttons.start.disabled = fields.source.disabled = true; info.textContent = 'Refreshing USB inputs…';
    try { const message = await environment.refreshUsbInputs(); if (!disposed) info.textContent = message; }
    catch (error) { if (!disposed) info.textContent = error?.message || 'USB discovery failed.'; }
    finally { refreshing = false; if (!disposed) { refreshUsb.disabled = state !== 'idle'; fields.source.disabled = state !== 'idle'; syncSelection(); } }
  });
  enrollUsb.addEventListener('click', async () => {
    if (disposed || refreshing || state !== 'idle') return;
    const choice = selection.sources().find(item => item.id === usbSelect.value && item.origin === 'physical' && item.availability === 'needs-enrollment');
    if (!choice) { info.textContent = 'Select a discovered USB device first.'; return; }
    refreshing = true; refreshUsb.disabled = enrollUsb.disabled = usbSelect.disabled = buttons.start.disabled = fields.source.disabled = true; info.textContent = 'Waiting for trusted USB device review…';
    try { const message = await environment.enrollUsbInput(choice.id, choice.instanceId); if (!disposed) info.textContent = message; }
    catch (error) { if (!disposed) info.textContent = error?.message || 'USB enrollment failed.'; }
    finally { refreshing = false; if (!disposed) { refreshUsb.disabled = fields.source.disabled = state !== 'idle'; syncSelection(); } }
  });
  usbSelect.addEventListener('change', () => { enrollUsb.disabled = state !== 'idle' || refreshing || !usbSelect.value; });
  const syncSelection = () => {
    const selected = selection.snapshot(), source = selection.sources().find(item => item.id === selected.source);
    const usbCandidates = selection.sources().filter(item => item.origin === 'physical' && item.availability === 'needs-enrollment'), previousUsb = usbSelect.value;
    usbSelect.replaceChildren(); const usbPlaceholder = document.createElement('option'); usbPlaceholder.value = ''; usbPlaceholder.textContent = usbCandidates.length ? 'Select a detected USBTMC instrument' : 'No USBTMC instruments discovered'; usbSelect.append(usbPlaceholder);
    for (const item of usbCandidates) { const option = document.createElement('option'); option.value = item.id; option.textContent = item.name; usbSelect.append(option); }
    usbSelect.value = usbCandidates.some(item => item.id === previousUsb) ? previousUsb : '';
    usbSelect.disabled = state !== 'idle' || refreshing || !usbCandidates.length; enrollUsb.disabled = state !== 'idle' || refreshing || !usbSelect.value;
    fields.source.replaceChildren();
    const placeholder = document.createElement('option'); placeholder.value = ''; placeholder.textContent = 'Select a recording input'; placeholder.disabled = true; fields.source.append(placeholder);
    for (const item of selection.sources()) { const option = document.createElement('option'); option.value = item.id; option.textContent = `${item.name}${item.availability === 'available' ? '' : item.availability === 'needs-enrollment' ? ' — discovered; not authorized for recording' : ` — ${item.availability}`}`; option.disabled = item.availability !== 'available'; if (item.diagnostic) option.title = item.diagnostic; fields.source.append(option); }
    fields.source.value = selected.source || ''; fields.inputChannel.replaceChildren();
    const choices = (source?.channels || []).map((channel, index) => [[index], channel]);
    if (source?.channels.length > 1) choices.push([source.channels.map((_, index) => index), 'All channels']);
    for (const [indices, text] of choices) { const option = document.createElement('option'); option.value = indices.join(','); option.textContent = text; fields.inputChannel.append(option); }
    fields.inputChannel.value = selected.channels.join(','); fields.channels.value = String(selected.channels.length);
    const profile = environment.resolve(selected.source, selected.instanceId), scope = profile?.kind === 'scope';
    deviceStatus.textContent = !source ? 'No recording input selected.' : [source.origin === 'simulated' ? 'Simulated device' : 'Device origin: ' + (source.origin || 'unknown'),
      `availability: ${source.availability}`, source.connection ? `connection: ${source.connection}` : null,
      source.operation ? `device state: ${source.operation}` : null, source.authorization ? `device authorization: ${source.authorization} (acquisition review still required)` : null,
      source.adapterImplemented === true ? 'adapter implemented' : source.adapterImplemented === false ? 'no acquisition adapter' : null,
      source.origin !== 'simulated' ? 'physical deployment and recording authorization must be independently verified' : null].filter(Boolean).join(' · ') + '.';
    fields.inputChannel.disabled = state !== 'idle' || !source; buttons.start.disabled = state !== 'idle' || refreshing || !source || !profile;
    fields.shape.closest('label').hidden = profile?.kind !== 'generator'; fields.scopeScale.closest('label').hidden = fields.scopeRateMode.closest('label').hidden = !scope;
    fields.frequency.closest('label').hidden = fields.amplitude.closest('label').hidden = profile?.mode === 'reviewed' && profile?.kind !== 'generator';
    scopeInfo.hidden = !scope;
    if (scope) scopeInfo.textContent = profile.mode === 'reviewed' ? (profile.description || 'Choose a voltage full scale and an explicit rate mode before reviewing this acquisition.') : 'Synthetic scope calibration: the selected amplitude is the gain in volts, offset is 0 V, and CH2 has a 90° phase shift. Both channels share one simulated acquisition. Values outside the chosen full scale are rejected; resampling is explicit.';
    fields.amplitude.parentNode.firstChild.nodeValue = scope ? 'Scope amplitude (V) ' : 'Amplitude ';
    buttons.start.textContent = profile?.mode === 'reviewed' ? 'Review acquisition' : 'Start simulated recording';
    if (state === 'idle' && selected.source !== lastSource && profile?.mode === 'reviewed') fields.duration.value = String(profile.defaultDuration ?? 0.1);
    if (state === 'idle' && selected.source !== lastSource) info.textContent = !selected.source ? 'The selected recording input is unavailable. Select an available source.' : !profile ? 'This input has no approved acquisition adapter; compatibility is unverified.' : profile.mode === 'reviewed' ? 'Review the selected input and acquisition settings before starting.' : scope ? 'Simulated scope amplitude is in volts; choose a full-scale voltage and explicit rate mode. Multichannel capture shares one simulated acquisition.' : 'Choose simulated settings and start.';
    lastSource = selected.source;
  };
  fields.source.addEventListener('change', () => { selection.select(fields.source.value); const selected = selection.snapshot(), profile = environment.resolve(selected.source, selected.instanceId); if (profile?.defaultChannels) selection.selectChannels(profile.defaultChannels); });
  fields.inputChannel.addEventListener('change', () => selection.selectChannels(fields.inputChannel.value.split(',').map(Number)));
  const unsubscribe = selection.subscribe(syncSelection); syncSelection();
  recordButton.addEventListener('click', () => actions.openToolbar());
  return { box, fields, info, buttons, setStatus(text) { info.textContent = text; }, setManifestStatus(text) { manifestStatus.textContent = text; },
    startPreview(settings) { liveToken = live.start({ channels: settings.channels, sampleRate: settings.sampleRate, maxFrames: Math.round(settings.sampleRate * settings.duration),
      ...((settings.unit === 'V' || settings.source === 'scope') ? { unitsPerFullScale: settings.unitsPerFullScale } : {}) }); },
    appendSamples(batch) { live.append(batch, liveToken); }, clearPreview() { live.clear(); liveToken = undefined; },
    resetDefaults() { actions.open(fields); },
    prepareOpen() { actions.prepareOpen(fields); },
    show() { box.hidden = false; },
    hide() { box.hidden = true; },
    mount(host) { host.append(box); box.hidden = false; return () => { if (box.parentNode === host) { box.hidden = true; panel.append(box); } }; },
    setState(next) { state = next; for (const input of Object.values(fields)) input.disabled = state !== 'idle'; refreshUsb.disabled = state !== 'idle' || refreshing; importInput.disabled = metadataExport.disabled = attachInput.disabled = state !== 'idle'; buttons.stop.disabled = state !== 'recording'; buttons.apply.disabled = state !== 'review'; buttons.cancel.disabled = !['recording', 'review'].includes(state); buttons.undo.disabled = buttons.redo.disabled = buttons.close.disabled = state !== 'idle'; selection.setLocked(state !== 'idle'); syncSelection(); },
    dispose() { disposed = true; unsubscribe(); live.clear(); box.remove(); } };
}

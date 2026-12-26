// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavRecordingControls.mjs
// This module creates explicitly simulated WAV recording controls and reports user actions to the owning editor controller.
import { createLiveRecordingPreview } from '/PanelInstances/Common/Waveform/Wav/LiveRecordingPreview.mjs';
import { identificationCancelledMessage } from '/DeviceManagement/BrowserUsbIdentification.mjs';
import { wavInstrumentStatus } from './WavInstrumentStatus.mjs';
import { mountScopePreview, createScopeOutputSource } from './WavScopePreview.mjs';
import { validateTekDpo2000bPreamble } from '/Instrumentation/TekDpo2000bWaveform.mjs';
import { instrumentDiagnostics } from './WavInstrumentDiagnostics.mjs';

export function createWavRecordingControls(panel, recordButton, actions, selection, environment) {
  const box = document.createElement('fieldset'); box.hidden = true; box.dataset.wavRecording = 'controls';
  const legend = document.createElement('legend'); legend.textContent = 'Record signal'; box.appendChild(legend);
  const fields = {};
  function field(key, label, type, value, choices) {
    const wrap = document.createElement('label'); wrap.textContent = `${label} `;
    const input = document.createElement(choices ? 'select' : 'input'); input.dataset.wavField = key;
    if (choices) for (const [v, text] of choices) { const option = document.createElement('option'); option.value = v; option.textContent = text; input.appendChild(option); }
    else { input.type = type; input.step = 'any'; }
    input.value = value; wrap.appendChild(input); box.appendChild(wrap); fields[key] = input;
  }
  field('source', 'Input device', '', 'generator', selection.sources().map(source => [source.id, source.name]));
  const authorizeMicrophone = document.createElement('button'); authorizeMicrophone.type = 'button'; authorizeMicrophone.dataset.wavAction = 'authorize-microphone'; authorizeMicrophone.textContent = 'Authorize Microphone'; authorizeMicrophone.hidden = true; box.appendChild(authorizeMicrophone);
  const refreshUsb = document.createElement('button'); refreshUsb.type = 'button'; refreshUsb.dataset.wavAction = 'refresh-usb'; refreshUsb.textContent = 'Refresh inputs'; box.appendChild(refreshUsb);
  const enrollUsb = document.createElement('button'); enrollUsb.type = 'button'; enrollUsb.dataset.wavAction = 'enroll-usb'; enrollUsb.textContent = 'Review selected USB device'; box.appendChild(enrollUsb);
  const identifyUsb = document.createElement('button'); identifyUsb.type = 'button'; identifyUsb.dataset.wavAction = 'identify-usb'; identifyUsb.textContent = 'Identify Instrument'; identifyUsb.hidden = true; box.appendChild(identifyUsb);
  const cancelIdentification = document.createElement('button'); cancelIdentification.type = 'button'; cancelIdentification.dataset.wavAction = 'cancel-identification'; cancelIdentification.textContent = 'Cancel identification'; cancelIdentification.hidden = true; box.appendChild(cancelIdentification);
  const identification = document.createElement('div'); identification.dataset.wavRecording = 'instrument-identification'; identification.setAttribute('role', 'status'); box.appendChild(identification);
  const configureScope = document.createElement('button'); configureScope.type = 'button'; configureScope.dataset.wavAction = 'configure-waveform'; configureScope.textContent = 'Review transfer changes…'; configureScope.hidden = true; configureScope.title = 'Review the inspected transfer settings and approve only the necessary changes.'; box.appendChild(configureScope);
  const inspectScope = document.createElement('button'); inspectScope.type = 'button'; inspectScope.dataset.wavAction = 'inspect-waveform'; inspectScope.textContent = 'Inspect waveform'; inspectScope.hidden = true; box.appendChild(inspectScope);
  const acquireScope = document.createElement('button'); acquireScope.type = 'button'; acquireScope.dataset.wavAction = 'acquire-waveform'; acquireScope.textContent = 'Acquire waveform'; acquireScope.hidden = true; box.appendChild(acquireScope);
  const cancelScope = document.createElement('button'); cancelScope.type = 'button'; cancelScope.dataset.wavAction = 'cancel-waveform'; cancelScope.textContent = 'Cancel instrument operation'; cancelScope.hidden = true; box.appendChild(cancelScope);
  const scopeDetails = document.createElement('p'); scopeDetails.dataset.wavRecording = 'scope-details'; scopeDetails.setAttribute('role', 'status'); box.appendChild(scopeDetails);
  const scopeWarning = document.createElement('p'); scopeWarning.dataset.wavRecording = 'scope-warning'; scopeWarning.setAttribute('role', 'alert'); box.appendChild(scopeWarning);
  field('inputChannel', 'Input channels', '', '0', [['0', 'Signal output']]);
  field('shape', 'Signal shape', '', 'sine', [['sine', 'Sine'], ['square', 'Square'], ['silence', 'Silence'], ['constant', 'Constant']]);
  field('frequency', 'Frequency (Hz)', 'number', '440'); field('amplitude', 'Amplitude', 'number', '0.5');
  field('rate', 'Requested source sample rate (Hz)', 'number', '48000'); fields.channels = { value: '1', disabled: false };
  field('wavRate', 'WAV sample rate', '', 'keep', [['keep', 'Keep WAV rate'], ['adopt', 'Adopt source rate (empty WAV only)']]);
  field('scopeScale', 'Scope ± full scale (V)', 'number', '1');
  field('scopeRateMode', 'Scope rate conversion', '', 'preserve', [['preserve', 'Preserve source timing'], ['resample', 'Resample to WAV rate']]);
  field('duration', 'Duration (seconds)', 'number', '1');
  field('mode', 'Mode', '', 'overwrite', [['overwrite', 'Overwrite at caret'], ['append', 'Append']]);
  field('start', 'Caret / start (seconds)', 'number', '0'); field('destination', 'First destination channel', 'number', '1');
  const scopeInfo = document.createElement('p'); scopeInfo.textContent = 'Synthetic scope calibration: the selected amplitude is the gain in volts, offset is 0 V, and CH2 has a 90° phase shift. Both channels share one simulated acquisition. Values outside the chosen full scale are rejected; resampling is explicit.'; box.append(scopeInfo);
  const advanced = document.createElement('details'); advanced.dataset.wavRecording = 'advanced';
  const advancedTitle = document.createElement('summary'); advancedTitle.textContent = 'Advanced settings'; advanced.append(advancedTitle);
  for (const key of ['inputChannel', 'shape', 'frequency', 'amplitude', 'rate', 'wavRate', 'scopeScale', 'scopeRateMode', 'mode', 'start', 'destination']) advanced.append(fields[key].closest('label'));
  advanced.append(scopeInfo); box.append(advanced);
  const info = document.createElement('div'); info.dataset.wavRecording = 'status'; info.textContent = 'Choose a recording input.'; box.appendChild(info);
  const deviceStatus = document.createElement('p'); deviceStatus.dataset.wavRecording = 'device-status'; box.appendChild(deviceStatus);
  const diagnostics = document.createElement('details'); diagnostics.dataset.wavRecording = 'device-diagnostics';
  const diagnosticsTitle = document.createElement('summary'); diagnosticsTitle.textContent = 'Instrument diagnostics';
  const diagnosticsText = document.createElement('p');
  const diagnosticReport = document.createElement('pre'); diagnosticReport.dataset.wavRecording = 'instrument-diagnostic-report';
  const exportDiagnostics = document.createElement('button'); exportDiagnostics.type = 'button'; exportDiagnostics.dataset.wavAction = 'export-instrument-diagnostics'; exportDiagnostics.textContent = 'Export diagnostics'; exportDiagnostics.hidden = true;
  diagnostics.append(diagnosticsTitle, diagnosticsText, diagnosticReport, exportDiagnostics); diagnostics.hidden = true; box.append(diagnostics);
  const microphoneNotice = document.createElement('p'); const inShell = Boolean(new URL(window.location.href).searchParams.get('nodevisionShell')); const microphoneHelp = inShell ? 'In Brave, open this workspace’s site controls, choose Site settings, and set Microphone to Ask or Block. Allow the recording panel when prompted.' : 'In Brave, open this workspace’s site controls, choose Site settings, and set Microphone to Ask or Block. Allow the separate Nodevision microphone window when prompted.';
  microphoneNotice.textContent = `If you previously allowed this workspace to use the microphone: ${microphoneHelp}`; microphoneNotice.hidden = true; box.appendChild(microphoneNotice);
  let microphonePermission, permissionUpdate;
  if (navigator.permissions?.query) navigator.permissions.query({ name: 'microphone' }).then(result => { if (disposed) return; microphonePermission = result; permissionUpdate = () => { microphoneNotice.textContent = result.state === 'granted' ? `This workspace currently has microphone permission. ${microphoneHelp}` : `If you previously allowed this workspace to use the microphone: ${microphoneHelp}`; }; result.addEventListener?.('change', permissionUpdate); permissionUpdate(); }).catch(() => {});
  const liveCanvas = document.createElement('canvas'), liveInfo = document.createElement('div');
  liveCanvas.width = 360; liveCanvas.height = 80; liveCanvas.setAttribute('aria-label', 'Recording waveform preview'); liveInfo.dataset.wavRecording = 'preview'; box.append(liveCanvas, liveInfo);
  const live = createLiveRecordingPreview(document, { canvas: liveCanvas, info: liveInfo }); let liveToken;
  live.clear();
  const buttons = {};
  for (const [id, text] of [['start', 'Start simulated recording'], ['stop', 'Stop'], ['apply', 'Apply recording'], ['cancel', 'Discard recording'], ['undo', 'Undo recording'], ['redo', 'Redo recording'], ['close', 'Close controls']]) {
    const button = document.createElement('button'); button.type = 'button'; button.dataset.wavAction = id; button.textContent = text; button.addEventListener('click', () => actions[id](fields)); box.appendChild(button); buttons[id] = button;
  }
  const imports = document.createElement('details'); imports.dataset.wavRecording = 'imports';
  const importTitle = document.createElement('summary'); importTitle.textContent = 'Import recording or instrumentation'; imports.append(importTitle); box.append(imports);
  const importHelp = document.createElement('p'); importHelp.textContent = 'To use a protected recording, export a WAV from the protected instrumentation window and select it below. Select its matching microphone or scope manifest first if available. Detected physical inputs require authorization and a connected acquisition provider.'; imports.appendChild(importHelp);
  const importLabel = document.createElement('label'); importLabel.textContent = 'Import an explicitly exported PCM16 WAV segment ';
  const importInput = document.createElement('input'); importInput.type = 'file'; importInput.accept = 'audio/wav,.wav'; importInput.dataset.wavAction = 'import';
  importInput.addEventListener('change', event => actions.import(event, fields)); importLabel.appendChild(importInput);
  const metadataLabel = document.createElement('label'); metadataLabel.textContent = 'Optional matching acquisition manifest (select before WAV) ';
  const metadataInput = document.createElement('input'); metadataInput.type = 'file'; metadataInput.accept = 'application/json,.json'; metadataInput.dataset.wavAction = 'import-manifest-file'; metadataLabel.appendChild(metadataInput); imports.appendChild(metadataLabel); imports.appendChild(importLabel); fields.manifest = metadataInput;
  const metadataExport = document.createElement('button'); metadataExport.type = 'button'; metadataExport.textContent = 'Export acquisition manifest…'; metadataExport.dataset.wavAction = 'import-manifest-export'; metadataExport.addEventListener('click', event => actions.exportManifest(event)); imports.appendChild(metadataExport);
  const attachLabel = document.createElement('label'); attachLabel.textContent = 'Attach matching acquisition manifest for this WAV (contents not authenticated) ';
  const attachInput = document.createElement('input'); attachInput.type = 'file'; attachInput.accept = 'application/json,.json'; attachInput.dataset.wavAction = 'import-manifest-attach'; attachInput.addEventListener('change', event => actions.attachManifest(event)); attachLabel.appendChild(attachInput); imports.appendChild(attachLabel);
  const manifestStatus = document.createElement('div'); manifestStatus.dataset.wavRecording = 'manifest-status'; imports.appendChild(manifestStatus);
  panel.appendChild(box);
  let state = 'idle', lastSource, lastDocumentStatus = '', refreshing = false, disposed = false, pendingCandidate, identificationController, identifiedInstrument, scopeController, scopeInspection, disposeScopePreview, lastDiagnostics, scopeOutputSource;
  function showDiagnostics(operation, message, details, identity = identifiedInstrument) {
    lastDiagnostics = instrumentDiagnostics({ operation, message, diagnostics: details, identity });
    diagnosticReport.textContent = JSON.stringify(lastDiagnostics, null, 2);
    exportDiagnostics.hidden = false; diagnostics.hidden = false;
  }
  exportDiagnostics.addEventListener('click', () => {
    if (!lastDiagnostics) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(lastDiagnostics, null, 2) + '\n'], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'nodevision-instrument-diagnostics.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  function clearScope() { scopeController?.abort(); scopeInspection = null; scopeOutputSource = null; scopeDetails.textContent = ''; disposeScopePreview?.(); disposeScopePreview = null; }
  function identificationText(result) {
    const display = value => typeof value === 'string' && value.trim() ? value : 'Not reported';
    return [['Manufacturer', result.manufacturer], ['Model', result.model], ['Serial number', result.serialNumber], ['Firmware', result.firmware], ['Connection', result.connection], ['Communication status', result.communicationStatus], ['Adapter compatibility', result.adapterCompatibility]].map(([label, value]) => `${label}: ${display(value)}`).join(' · ');
  }
  const refreshInputs = async () => {
    if (disposed || refreshing || identificationController || scopeController || state !== 'idle') return;
    clearScope();
    identification.textContent = ''; identifiedInstrument = undefined;
    refreshing = true; refreshUsb.disabled = enrollUsb.disabled = buttons.start.disabled = fields.source.disabled = true; info.textContent = 'Refreshing inputs…';
    try { const message = await environment.refreshInputs(); if (!disposed) info.textContent = message; }
    catch (error) { if (!disposed) info.textContent = error?.message || 'Input discovery failed.'; }
    finally { refreshing = false; if (!disposed) { refreshUsb.disabled = state !== 'idle'; fields.source.disabled = state !== 'idle'; syncSelection(); } }
  };
  refreshUsb.addEventListener('click', refreshInputs);
  identifyUsb.addEventListener('click', async () => {
    if (disposed || refreshing || identificationController || scopeController || state !== 'idle') return;
    const choice = selection.sources().find(item => item.id === pendingCandidate?.id && item.instanceId === pendingCandidate.instanceId && item.origin === 'physical' && item.availability === 'needs-enrollment');
    if (!choice) { identification.textContent = 'Select a detected USBTMC instrument first.'; return; }
    identifiedInstrument = undefined;
    const controller = new AbortController(); identificationController = controller; syncSelection();
    identification.textContent = 'Opening the separate instrument review. Approve identification there to continue.';
    try {
      const result = await environment.identifyUsbInput(choice.id, choice.instanceId, { signal: controller.signal, onStatus(message) { if (!disposed && identificationController === controller && !controller.signal.aborted) identification.textContent = message; } });
      if (!disposed && identificationController === controller && !controller.signal.aborted && pendingCandidate?.id === choice.id && pendingCandidate.instanceId === choice.instanceId && selection.sources().some(item => item.id === choice.id && item.instanceId === choice.instanceId)) { identifiedInstrument = result; identification.textContent = identificationText(result); }
    } catch (error) {
      if (!disposed && identificationController === controller) { identification.textContent = controller.signal.aborted || error?.message === identificationCancelledMessage ? identificationCancelledMessage : `Instrument identification failed: ${error?.message || 'Communication unavailable.'}`; showDiagnostics('identify', error?.message || 'Communication unavailable.', error?.diagnostics); }
    } finally { if (identificationController === controller) { identificationController = null; if (!disposed) syncSelection(); } }
  });
  cancelIdentification.addEventListener('click', () => identificationController?.abort());
  async function scopeOperation(operation) {
    if (disposed || refreshing || identificationController || scopeController || state !== 'idle') return;
    const choice = selection.sources().find(item => item.id === pendingCandidate?.id && item.instanceId === pendingCandidate.instanceId && item.origin === 'physical' && item.availability === 'needs-enrollment');
    if (!choice) { scopeDetails.textContent = 'Select a detected USBTMC instrument first.'; return; }
    let owner;
    try { owner = operation === 'inspect' ? actions.instrumentOwner() : scopeInspection?.owner; if (!owner?.valid()) throw Error('The WAV document changed. Inspect the waveform again.'); }
    catch (error) { scopeDetails.textContent = error.message; return; }
    if (operation !== 'inspect' && (!scopeInspection || scopeInspection.source !== choice.id || scopeInspection.instanceId !== choice.instanceId)) { scopeDetails.textContent = 'Inspect this instrument before continuing.'; return; }
    if (operation === 'inspect') clearScope();
    const controller = new AbortController(); scopeController = controller; syncSelection();
    scopeDetails.textContent = `Opening the separate ${operation === 'inspect' ? 'waveform inspection' : operation === 'configure' ? 'transfer format' : 'waveform acquisition'} review…`;
    try {
      const result = await environment.waveformUsbInput(choice.id, choice.instanceId, operation, owner.documentId, owner.documentRevision, { inspectionId: scopeInspection?.result.inspectionId, signal: controller.signal, onStatus(message) { if (!disposed && scopeController === controller && !controller.signal.aborted) scopeDetails.textContent = message; } });
      if (disposed || scopeController !== controller || controller.signal.aborted) return;
      if (!owner.valid() || pendingCandidate?.id !== choice.id || pendingCandidate.instanceId !== choice.instanceId || !selection.sources().some(item => item.id === choice.id && item.instanceId === choice.instanceId)) throw Error('The WAV document or selected instrument changed. Inspect again.');
      if (operation === 'configure') {
        if (result.configured !== true || !result.previous || !result.current) throw Error('Invalid transfer configuration result.');
        const previous = result.previous, current = result.current; scopeInspection = null;
        scopeWarning.textContent = '';
        scopeDetails.textContent = `Transfer configured: ${current.source}, ${current.encoding}, points ${current.start}–${current.stop}. Previous transfer settings: ${previous.source}, ${previous.encoding}, points ${previous.start}–${previous.stop}. These settings persist and the previous settings are not automatically restored. Inspect the waveform before acquisition.`;
      } else if (operation === 'inspect') {
        if (!/^[a-f0-9]{48}$/.test(result.inspectionId || '') || !result.identity) throw Error('Invalid waveform inspection result.');
        if (!result.preflight || typeof result.preflight.needsConfiguration !== 'boolean') throw Error('Invalid waveform preflight result.');
        scopeInspection = { result, owner, source: choice.id, instanceId: choice.instanceId };
        if (result.preflight.needsConfiguration) {
          const p = result.preflight, changes = Array.isArray(p.changes) ? p.changes.map(change => `${change.setting}: ${change.from} → ${change.to}`).join('; ') : '';
          scopeDetails.textContent = `Configuration required. ${p.reason || ''} ${changes}. ${p.partial ? 'Only the first portion of the available record will be transferred. ' : ''}${/^RED/i.test(p.current?.resolution || '') ? 'The instrument reports reduced-resolution (filtered or decimated) transfer data. ' : ''}Choose Review transfer changes to approve the proposed changes.`;
        } else {
          validateTekDpo2000bPreamble(result.metadata);
          if (result.metadata.channel !== 'CH1' || result.metadata.pointOrder !== 'LINEAR' || result.metadata.points > 100000) throw Error('Waveform configuration is not supported for CH1 acquisition.');
          const m = result.metadata, name = [result.identity.manufacturer, result.identity.model, result.identity.serialNumber].filter(Boolean).join(' ');
          scopeDetails.textContent = `${name} · CH1 · transfer range setting ${m.dataStart}–${m.dataStop} · record length ${m.recordLength} · ${m.points} samples to transfer · interval ${m.xIncrement} s · first point ${m.xZero} s · ${m.encoding} ${m.bytesPerPoint * 8}-bit ${m.byteOrder} · calibration: (${m.yMultiplier} × (sample − ${m.yOffset})) + ${m.yZero} V. ${result.preflight.partial ? 'Only the first portion of the available record will be transferred. ' : ''}${/^RED/i.test(result.preflight.current?.resolution || '') ? 'The instrument reports reduced-resolution (filtered or decimated) transfer data. ' : ''}Select Acquire waveform and approve it separately.`;
        }
      } else {
        const original = scopeInspection.result;
        for (const key of ['recordLength','dataStart','dataStop','acquisitionState','acquisitionCount','channel','points','bytesPerPoint','encoding','format','byteOrder','pointFormat','pointOffset','pointOrder','xIncrement','xZero','xUnit','yMultiplier','yOffset','yZero','yUnit']) if (result.metadata?.[key] !== original.metadata[key]) throw Error('Waveform metadata changed. Inspect it again.');
        for (const key of ['manufacturer','model','serialNumber','firmware']) if (result.identity?.[key] !== original.identity[key]) throw Error('Instrument identity changed. Inspect it again.');
        const outputSource = createScopeOutputSource(result, original.inspectionId, owner);
        disposeScopePreview?.(); disposeScopePreview = mountScopePreview(panel, result, original.inspectionId, owner); scopeOutputSource = outputSource;
        scopeInspection = null;
        scopeDetails.textContent = 'Released CH1 waveform is shown in the WAV editor. The calibrated preview does not alter the WAV file. Inspect again to acquire another waveform.';
      }
    } catch (error) { if (!disposed && scopeController === controller) { scopeDetails.textContent = `Instrument waveform ${operation} failed: ${error?.message || 'Communication unavailable.'}`; showDiagnostics(operation, error?.message || 'Communication unavailable.', error?.diagnostics, scopeInspection?.result?.identity || identifiedInstrument); scopeInspection = null; } }
    finally { if (scopeController === controller) { scopeController = null; if (!disposed) syncSelection(); } }
  }
  inspectScope.addEventListener('click', () => { void scopeOperation('inspect'); });
  configureScope.addEventListener('click', () => { void scopeOperation('configure'); });
  acquireScope.addEventListener('click', () => { void scopeOperation('acquire'); });
  cancelScope.addEventListener('click', () => scopeController?.abort());
  authorizeMicrophone.addEventListener('click', async event => {
    if (disposed || refreshing || state !== 'idle') return;
    const selected = selection.snapshot(), source = selection.sources().find(item => item.id === selected.source && item.instanceId === selected.instanceId);
    if (!source?.discoveryOnly) { info.textContent = 'Select a detected browser microphone first.'; return; }
    try { info.textContent = await environment.authorizeMicrophone(event, source); }
    catch (error) { if (!disposed) info.textContent = error?.message || 'Microphone authorization failed.'; }
  });
  enrollUsb.addEventListener('click', async () => {
    if (disposed || refreshing || state !== 'idle') return;
    const choice = selection.sources().find(item => item.id === pendingCandidate?.id && item.instanceId === pendingCandidate.instanceId && item.origin === 'physical' && item.availability === 'needs-enrollment');
    if (!choice) { info.textContent = 'Select a discovered USB device first.'; return; }
    refreshing = true; refreshUsb.disabled = enrollUsb.disabled = buttons.start.disabled = fields.source.disabled = true; info.textContent = 'Waiting for trusted USB device review…';
    try { const message = await environment.enrollUsbInput(choice.id, choice.instanceId); if (!disposed) info.textContent = message; }
    catch (error) { if (!disposed) info.textContent = error?.message || 'USB enrollment failed.'; }
    finally { refreshing = false; if (!disposed) { refreshUsb.disabled = fields.source.disabled = state !== 'idle'; syncSelection(); } }
  });
  const syncSelection = () => {
    const selected = selection.snapshot(), options = selection.sources();
    if (pendingCandidate && !options.some(item => item.id === pendingCandidate.id && item.instanceId === pendingCandidate.instanceId && item.availability === 'needs-enrollment')) { pendingCandidate = null; clearScope(); }
    const source = options.find(item => item.id === (pendingCandidate?.id || selected.source));
    authorizeMicrophone.hidden = !source?.discoveryOnly; authorizeMicrophone.disabled = state !== 'idle' || refreshing || authorizeMicrophone.hidden;
    microphoneNotice.hidden = inShell || source?.endpointKind !== 'audioinput';
    enrollUsb.hidden = !pendingCandidate || source?.origin !== 'physical' || !environment.usbEnrollmentAvailable; enrollUsb.disabled = state !== 'idle' || refreshing || enrollUsb.hidden;
    identifyUsb.hidden = !pendingCandidate || source?.origin !== 'physical' || !environment.usbIdentificationAvailable;
    identifyUsb.disabled = identifyUsb.hidden || state !== 'idle' || refreshing || Boolean(identificationController || scopeController);
    const canScope = Boolean(pendingCandidate && source?.origin === 'physical' && source.id?.startsWith('usbtmc-') && environment.usbWaveformAvailable);
    configureScope.hidden = inspectScope.hidden = acquireScope.hidden = !canScope;
    inspectScope.disabled = !canScope || state !== 'idle' || refreshing || Boolean(identificationController || scopeController) || actions.documentReady?.() === false;
    configureScope.disabled = inspectScope.disabled || !scopeInspection?.result.preflight?.needsConfiguration || !scopeInspection.owner.valid();
    acquireScope.disabled = inspectScope.disabled || !scopeInspection || scopeInspection.result.preflight?.needsConfiguration || !scopeInspection.result.metadata || !scopeInspection.owner.valid();
    cancelScope.hidden = !scopeController; cancelScope.disabled = !scopeController || scopeController.signal.aborted;
    cancelIdentification.hidden = !identificationController; cancelIdentification.disabled = !identificationController || identificationController.signal.aborted;
    fields.source.disabled = state !== 'idle' || refreshing || Boolean(identificationController || scopeController);
    refreshUsb.disabled = state !== 'idle' || refreshing || Boolean(identificationController || scopeController);
    fields.source.replaceChildren();
    const placeholder = document.createElement('option'); placeholder.value = ''; placeholder.textContent = 'Select a recording input'; placeholder.disabled = true; fields.source.append(placeholder);
    const usbNameCounts = new Map(), usbNameIndices = new Map();
    for (const item of options) if (item.origin === 'physical' && item.id.startsWith('usbtmc-')) usbNameCounts.set(item.name, (usbNameCounts.get(item.name) || 0) + 1);
    for (const item of options) { const option = document.createElement('option'); option.value = item.id; const availability = item.availability === 'available' ? '' : item.availability === 'needs-enrollment' ? ' — detected; authorization required' : item.instanceId?.startsWith('browser.media:') ? ' — unavailable' : ` — ${item.availability}`; let name = item.name; if (item.origin === 'physical' && item.id.startsWith('usbtmc-') && usbNameCounts.get(item.name) > 1) { const index = (usbNameIndices.get(item.name) || 0) + 1; usbNameIndices.set(item.name, index); name += ` (USB instrument ${index})`; } option.textContent = `${name}${availability}`; option.disabled = !['available', 'needs-enrollment'].includes(item.availability); if (item.discoveryOnly) option.dataset.discoveryOnly = 'true'; if (item.diagnostic) option.title = item.diagnostic; fields.source.append(option); }
    fields.source.value = pendingCandidate?.id || selected.source || ''; fields.inputChannel.replaceChildren();
    // Browser microphone channel count is chosen in the trusted authorization
    // panel. Offer only that approved output here so the editor cannot silently
    // request a different count after authorization.
    const browserMicrophone = source?.endpointKind === 'audioinput' && source.instanceId?.startsWith('browser.media:');
    const choices = browserMicrophone && !source.discoveryOnly && source.channels.length > 1
      ? [[source.channels.map((_, index) => index), 'All authorized channels']]
      : (source?.channels || []).map((channel, index) => [[index], channel]);
    if (!browserMicrophone && source?.channels.length > 1) choices.push([source.channels.map((_, index) => index), 'All channels']);
    for (const [indices, text] of choices) { const option = document.createElement('option'); option.value = indices.join(','); option.textContent = text; fields.inputChannel.append(option); }
    fields.inputChannel.value = selected.channels.join(','); fields.channels.value = String(selected.channels.length);
    const profile = pendingCandidate ? null : environment.resolve(selected.source, selected.instanceId), scope = profile?.kind === 'scope';
    const usbInstrument = source?.origin === 'physical' && source.id?.startsWith('usbtmc-');
    const instrumentStatus = wavInstrumentStatus({ source, identified: identifiedInstrument, canIdentify: !identifyUsb.hidden, canEnroll: !enrollUsb.hidden, profile });
    deviceStatus.textContent = (canScope ? scopeController ? 'Instrument operation in progress; follow the separate review window.' : scopeInspection?.result.preflight?.needsConfiguration ? 'Transfer configuration requires review.' : scopeInspection?.result.metadata ? 'Configuration verified; ready to acquire with separate approval.' : `${identifiedInstrument ? 'Instrument identified' : 'USB instrument detected'}. Display CH1 on the oscilloscope, capture the desired signal, then stop acquisition before inspection.` : instrumentStatus) || (!source ? 'No recording input selected.' : browserMicrophone
      ? (source.diagnostic || (source.discoveryOnly ? 'Microphone detected; authorization required.' : 'Microphone ready.'))
      : [source.origin === 'simulated' ? 'Simulated device' : 'Device origin: ' + (source.origin || 'unknown'),
      `availability: ${source.availability}`, source.connection ? `connection: ${source.connection}` : null,
      source.operation ? `device state: ${source.operation}` : null, source.authorization ? `device authorization: ${source.authorization} (acquisition review still required)` : null,
      source.adapterImplemented === true ? 'adapter implemented' : source.adapterImplemented === false ? 'no acquisition adapter' : null,
      pendingCandidate ? 'discovery only; recording is not authorized or available' : null, source.diagnostic || null].filter(Boolean).join(' · ') + '.');
    diagnostics.hidden = !lastDiagnostics && (!usbInstrument || !source.diagnostic); diagnosticsText.textContent = usbInstrument ? source.diagnostic || '' : '';
    fields.inputChannel.disabled = state !== 'idle' || Boolean(pendingCandidate) || !source || !source.channels.length; buttons.start.disabled = state !== 'idle' || refreshing || !source || !profile || actions.documentReady?.() === false;
    buttons.start.hidden = profile?.embedded === true || Boolean(usbInstrument && !profile);
    for (const key of ['stop', 'apply', 'cancel', 'undo', 'redo']) buttons[key].hidden = Boolean(usbInstrument && !profile);
    liveCanvas.hidden = liveInfo.hidden = Boolean(usbInstrument && !profile);
    advanced.hidden = imports.hidden = Boolean(usbInstrument && !profile); fields.inputChannel.closest('label').hidden = Boolean(usbInstrument && !profile); fields.duration.closest('label').hidden = Boolean(usbInstrument && !profile);
    fields.shape.closest('label').hidden = profile?.kind !== 'generator'; fields.scopeScale.closest('label').hidden = fields.scopeRateMode.closest('label').hidden = !scope;
    fields.frequency.closest('label').hidden = fields.amplitude.closest('label').hidden = Boolean(source?.discoveryOnly || profile?.mode === 'reviewed' && profile?.kind !== 'generator');
    scopeInfo.hidden = !scope;
    if (scope) scopeInfo.textContent = profile.mode === 'reviewed' ? (profile.description || 'Choose a voltage full scale and an explicit rate mode before reviewing this acquisition.') : 'Synthetic scope calibration: the selected amplitude is the gain in volts, offset is 0 V, and CH2 has a 90° phase shift. Both channels share one simulated acquisition. Values outside the chosen full scale are rejected; resampling is explicit.';
    fields.amplitude.parentNode.firstChild.nodeValue = scope ? 'Scope amplitude (V) ' : 'Amplitude ';
    buttons.start.textContent = profile?.startLabel || (profile?.mode === 'reviewed' ? 'Review acquisition' : profile?.kind === 'generator' ? 'Start virtual generator' : 'Start recording');
    if (state === 'idle' && selected.source !== lastSource && profile?.mode === 'reviewed') fields.duration.value = String(profile.defaultDuration ?? 0.1);
    if (state === 'idle' && selected.source !== lastSource) info.textContent = canScope ? '' : !selected.source ? 'The selected recording input is unavailable. Select an available source.' : !profile ? (source?.diagnostic || 'This input has no approved acquisition adapter; compatibility is unverified.') : profile.mode === 'reviewed' ? 'Review the selected input and acquisition settings before starting.' : scope ? 'Simulated scope amplitude is in volts; choose a full-scale voltage and explicit rate mode. Multichannel capture shares one simulated acquisition.' : 'Choose generator settings and start.';
    if (state === 'idle' && actions.documentReady?.() === false) { lastDocumentStatus = actions.documentStatus?.() || 'The WAV document is not ready for recording.'; info.textContent = lastDocumentStatus; }
    else if (lastDocumentStatus) { if (info.textContent === lastDocumentStatus) info.textContent = profile?.mode === 'reviewed' ? 'Review the selected input and acquisition settings before starting.' : 'Choose a recording input.'; lastDocumentStatus = ''; }
    if (state === 'idle' && profile?.embedded && info.textContent === 'Complete microphone authorization in the recording panel.') info.textContent = 'Microphone authorized. Set the recording options, then choose Review recording and Continue to microphone.';
    lastSource = selected.source;
    queueMicrotask(() => { if (!disposed) actions.publish?.(fields); });
  };
  fields.source.addEventListener('change', () => { clearScope(); identification.textContent = ''; identifiedInstrument = undefined; const item = selection.sources().find(source => source.id === fields.source.value); void environment.closeOtherMicrophone?.(item?.id, item?.instanceId); if (item?.availability === 'needs-enrollment' && !item.discoveryOnly) { pendingCandidate = { id: item.id, instanceId: item.instanceId }; selection.clear(); syncSelection(); info.textContent = item.id?.startsWith('usbtmc-') ? '' : (item.diagnostic || 'This input requires authorization before recording.'); return; } pendingCandidate = null; selection.select(fields.source.value); const selected = selection.snapshot(), profile = environment.resolve(selected.source, selected.instanceId); if (profile?.defaultChannels) selection.selectChannels(profile.defaultChannels); syncSelection(); });
  fields.inputChannel.addEventListener('change', () => selection.selectChannels(fields.inputChannel.value.split(',').map(Number)));
  for (const input of Object.values(fields)) if (input?.addEventListener) { input.addEventListener('input', () => actions.publish?.(fields)); input.addEventListener('change', () => actions.publish?.(fields)); }
  const unsubscribe = selection.subscribe(event => { if (event?.type === 'selected' || event?.type === 'invalidated') pendingCandidate = null; if (identificationController && (!pendingCandidate || !selection.sources().some(item => item.id === pendingCandidate.id && item.instanceId === pendingCandidate.instanceId))) identificationController.abort(); const selected = selection.snapshot(), profile = environment.resolve(selected.source, selected.instanceId); if (!selected.locked && selected.source && !selected.channels.length && profile?.defaultChannels) { selection.selectChannels(profile.defaultChannels); return; } syncSelection(); }); syncSelection();
  recordButton.addEventListener('click', () => actions.openToolbar());
  return { box, fields, info, buttons, setStatus(text) { info.textContent = text; }, setManifestStatus(text) { manifestStatus.textContent = text; },
    scopeOutputSource() { return !disposed && scopeOutputSource?.valid() ? scopeOutputSource : null; },
    startPreview(settings) { liveToken = live.start({ channels: settings.channels, sampleRate: settings.sampleRate, maxFrames: Math.round(settings.sampleRate * settings.duration),
      ...((settings.unit === 'V' || settings.source === 'scope') ? { unitsPerFullScale: settings.unitsPerFullScale } : {}) }); },
    appendSamples(batch) { live.append(batch, liveToken); }, clearPreview() { live.clear(); liveToken = undefined; },
    resetDefaults() { actions.open(fields); },
    prepareOpen() { actions.prepareOpen(fields); },
    show() { box.hidden = false; actions.publish?.(fields); void refreshInputs(); },
    hide() { identificationController?.abort(); scopeController?.abort(); box.hidden = true; actions.publish?.(fields); },
    mount(host) { host.append(box); box.hidden = false; actions.publish?.(fields); void refreshInputs(); return () => { if (box.parentNode === host) { identificationController?.abort(); scopeController?.abort(); box.hidden = true; panel.append(box); actions.publish?.(fields); } }; },
    setState(next) { state = next; for (const input of Object.values(fields)) input.disabled = state !== 'idle'; refreshUsb.disabled = state !== 'idle' || refreshing; importInput.disabled = metadataExport.disabled = attachInput.disabled = state !== 'idle'; buttons.stop.disabled = state !== 'recording'; buttons.apply.disabled = state !== 'review'; buttons.cancel.disabled = !['preparing', 'verifying', 'recording', 'review'].includes(state); buttons.undo.disabled = buttons.redo.disabled = buttons.close.disabled = state !== 'idle'; selection.setLocked(state !== 'idle'); syncSelection(); },
    dispose() { disposed = true; identificationController?.abort(); clearScope(); unsubscribe(); microphonePermission?.removeEventListener?.('change', permissionUpdate); live.clear(); box.remove(); } };
}

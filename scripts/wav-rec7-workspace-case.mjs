// Nodevision/scripts/wav-rec7-workspace-case.mjs
// This browser expression checks the production WAV toolbar, waveform Layers selection, recording transaction, and persistence in a disposable workspace.
(async () => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms)), checks = [];
  const check = (value, label) => { if (!value) throw Error(label); checks.push(label); };
  const wait = async (fn, label) => { for (let i = 0; i < 600; i++) { const value = fn(); if (value) return value; await pause(25); } throw Error(`Timeout: ${label}`); };
  const login = document.querySelector('#login-form'); login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'login');
  const toolbar = await import('/panels/createToolbar.mjs'); await toolbar.createToolbar();
  const { createBlankFile } = await import('/TemplateSystem/TemplateApi.mjs');
  await createBlankFile('', 'rec7-disposable.wav', { sampleRate: 8000, channels: 1 });
  await createBlankFile('', 'rec7-second.wav', { sampleRate: 8000, channels: 1 });
  await createBlankFile('', 'rec7-disposal.wav', { sampleRate: 8000, channels: 1 });
  await createBlankFile('', 'rec7-unrelated.html');
  const workspace = await import('/panels/workspace.mjs');
  let cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass: 'EditorPanel', filePath: 'rec7-disposable.wav' });
  await wait(() => cell.textContent.includes('Simulated recording available'), 'WAV ready');
  const tabs = await import('/panels/panelTabs.mjs'), first = cell.__nvPanelTabs.tabs.find(tab => tab.tabId === cell.__nvPanelTabs.activeTabId);
  await wait(() => cell.textContent.includes('Waveform ready') || cell.textContent.includes('Waveform unavailable'), 'waveform outcome'); check(cell.textContent.includes('Waveform ready'), 'empty WAV waveform loads: ' + cell.textContent.slice(-500));
  const originalDisk = new Uint8Array(await (await fetch('/Notebook/rec7-disposable.wav?initial', { cache: 'no-store' })).arrayBuffer());
  const getMedia = navigator.mediaDevices.getUserMedia; let requests = 0; navigator.mediaDevices.getUserMedia = () => { requests++; throw Error('unexpected physical media'); };
  const menu = async (parent, command) => { document.querySelector(`#global-toolbar [data-heading="${parent}"] > button`).click(); await pause(40); const button = await wait(() => document.querySelector(`[data-heading="${command}"] > button`), command); check(!button.disabled, `${command} is enabled`); button.click(); };
  await menu('Edit', 'Record Signal');
  const controls = await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]:not([hidden])'), 'recording sub-toolbar');
  const widget = controls.closest('.nv-wav-record-toolbar');
  check(widget && widget.getBoundingClientRect().height > 30 && getComputedStyle(widget).overflowY === 'auto', 'recording controls use a scrollable full-height toolbar widget');
  if (window.__nvRec7VisualCapture) { window.__nvRec7VisualReady = true; await new Promise(resolve => { window.__nvRec7VisualResume = resolve; }); }
  const field = name => controls.querySelector(`[data-wav-field="${name}"]`), action = name => controls.querySelector(`[data-wav-action="${name}"]`);
  check(field('source').value === 'generator', 'sub-toolbar selects the virtual generator');
  field('rate').value = '16000';
  action('close').click(); await wait(() => !document.querySelector('#sub-toolbar [data-wav-recording="controls"]'), 'recording toolbar closed');
  await menu('Edit', 'Record Signal'); await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]') === controls, 'recording toolbar reopened');
  check(document.querySelectorAll('[data-wav-recording="controls"]').length === 1, 'reopening reuses the same recording controls without duplicates');
  check(field('rate').value === '16000', 'reopening the toolbar preserves the requested source rate'); field('rate').value = '8000';
  const events = []; window.addEventListener('toolbarAction', e => events.push(e.detail)); window.alert = text => events.push({alert: text});
  await menu('View', 'View Layers'); await pause(300); const provider = (await import('/PanelInstances/Common/Waveform/Layers/WaveformLayerRegistry.mjs')).activeWaveformProvider();
  const scope = await wait(() => document.querySelector('[data-wav-source="scope"]'), 'waveform Layers recording inputs; mode=' + window.NodevisionState.currentMode + ' path=' + window.NodevisionState.activeEditorFilePath + ' editor=' + cell.isConnected + ' provider=' + Boolean(provider) + ' events=' + JSON.stringify(events) + ' panels=' + document.body.innerText.slice(-700));
  scope.click(); check(field('source').value === 'scope' && !action('start').disabled, 'Layers selects the simulated scope without starting acquisition');
  const layersCell = document.querySelector('[data-wav-source="scope"]').closest('.panel-cell'); await menu('View', 'View Layers'); await pause(100);
  check(document.querySelectorAll('[data-wav-source="scope"]').length === 1 && layersCell?.isConnected && cell.isConnected, 'reopening Layers reuses the companion without replacing the editor');
  document.querySelector('[data-wav-input-channel="1"]').click(); document.querySelector('[data-wav-input-channel="0"]').click();
  check(field('inputChannel').value === '1', 'scope channel selection in Layers updates the toolbar');
  field('inputChannel').value = '0,1'; field('inputChannel').dispatchEvent(new Event('change', { bubbles: true }));
  check([...document.querySelectorAll('[data-wav-input-channel]')].every(input => input.checked), 'toolbar channel selection updates Layers');
  field('source').value = 'generator'; field('source').dispatchEvent(new Event('change', { bubbles: true }));
  check(document.querySelector('[data-wav-source="generator"]').checked, 'toolbar source selection updates Layers');
  check(requests === 0 && !cell.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'source selection neither requests media nor changes the WAV');
  const second = await window.__nvOpenPanelTab(cell, 'GraphicalEditor', 'EditorPanel', { filePath: 'rec7-second.wav', allowDuplicateTab: true });
  await wait(() => second?.contentElement.textContent.includes('Simulated recording available'), 'second WAV ready');
  await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]') !== controls, 'second WAV toolbar');
  const secondControls = document.querySelector('#sub-toolbar [data-wav-recording="controls"]');
  secondControls.querySelector('[data-wav-field="source"]').value = 'scope'; secondControls.querySelector('[data-wav-field="source"]').dispatchEvent(new Event('change', { bubbles: true }));
  tabs.activatePanelTab(cell, first.tabId); await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]') === controls, 'first WAV toolbar restored');
  check(field('source').value === 'generator', 'switching tabs restores the first WAV source selection');
  tabs.activatePanelTab(cell, second.tabId); await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]') === secondControls, 'second WAV selection restored');
  check(secondControls.querySelector('[data-wav-field="source"]').value === 'scope', 'second WAV retains an independent source selection');
  tabs.closePanelTab(cell, second.tabId, { force: true }); tabs.activatePanelTab(cell, first.tabId);
  await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]') === controls, 'toolbar after second editor disposal');
  const htmlTab = await window.__nvOpenPanelTab(cell, 'GraphicalEditor', 'EditorPanel', { filePath: 'rec7-unrelated.html', allowDuplicateTab: true });
  await wait(() => htmlTab && window.NodevisionState.currentMode === 'HTMLediting', 'HTML tab active');
  await wait(() => !document.querySelector('#sub-toolbar [data-wav-recording="controls"]'), 'WAV toolbar hidden in HTML tab');
  tabs.activatePanelTab(cell, first.tabId); await wait(() => window.NodevisionState.currentMode === 'GraphicalEditing' && window.NodevisionState.activeEditorFilePath === 'rec7-disposable.wav', 'WAV tab reactivated');
  await menu('Edit', 'Record Signal'); await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]') === controls, 'WAV toolbar reopened after HTML tab');
  tabs.closePanelTab(cell, htmlTab.tabId, { force: true }); check(!htmlTab.contentElement.isConnected, 'unrelated editor disposal leaves the WAV controls available');
  const disposalTab = await window.__nvOpenPanelTab(cell, 'GraphicalEditor', 'EditorPanel', { filePath: 'rec7-disposal.wav', allowDuplicateTab: true });
  await wait(() => disposalTab?.contentElement.textContent.includes('Simulated recording available'), 'disposal WAV ready');
  await menu('Edit', 'Record Signal'); const disposalControls = await wait(() => { const current = document.querySelector('#sub-toolbar [data-wav-recording="controls"]:not([hidden])'); return current && current !== controls ? current : null; }, 'disposal WAV controls');
  disposalControls.querySelector('[data-wav-field="duration"]').value = '5'; const beforeDisposalConfirm = window.confirm; window.confirm = () => true;
  disposalControls.querySelector('[data-wav-action="start"]').click(); await wait(() => !disposalControls.querySelector('[data-wav-action="stop"]').disabled, 'disposal recording active');
  const disposalApi = disposalTab.contentElement.querySelector('[data-nv-wav-editor]').__nvWavApi;
  let reloadBlocked = false; try { await disposalApi.reload(); } catch { reloadBlocked = true; }
  check(reloadBlocked, 'document replacement is refused while acquisition is active');
  tabs.activatePanelTab(cell, first.tabId); tabs.closePanelTab(cell, disposalTab.tabId, { force: true }); window.confirm = beforeDisposalConfirm;
  await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]') === controls, 'WAV controls restored after disposal');
  check((await (await fetch('/Notebook/rec7-disposal.wav?after', { cache:'no-store' })).arrayBuffer()).byteLength === 44, 'disposing another editor during acquisition leaves its WAV unchanged');
  await wait(() => document.querySelector('[data-wav-source="generator"]'), 'first WAV Layers restored'); document.querySelector('[data-wav-source="generator"]').click();
  const originalReviewConfirm = window.confirm;
  window.confirm = () => { field('source').value = 'scope'; field('source').dispatchEvent(new Event('change', { bubbles:true })); return true; };
  action('start').click(); window.confirm = originalReviewConfirm;
  check(controls.textContent.includes('recording source changed during acquisition review') && !cell.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'a source change during review rejects the stale acquisition');
  field('source').value = 'generator'; field('source').dispatchEvent(new Event('change', { bubbles:true }));
  if (window.__nvRec7DynamicTest) {
    const previous = window.confirm; window.confirm = () => true; field('duration').value = '5'; action('start').click();
    await wait(() => !action('stop').disabled, 'dynamic-source acquisition active'); window.__nvRec7TestCatalog.disconnect();
    await wait(() => controls.textContent.includes('pending samples were discarded'), 'dynamic-source cancellation');
    check(!field('source').value && action('start').disabled && !cell.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'disconnect invalidates the selected source and discards active samples');
    window.__nvRec7TestCatalog.replace(); check(!field('source').value, 'reappearing source is not selected automatically');
    field('source').value = 'generator'; field('source').dispatchEvent(new Event('change', { bubbles:true }));
    check(action('start').disabled && controls.textContent.includes('compatibility is unverified'), 'a reused source ID cannot acquire through the previous instance adapter');
    window.__nvRec7TestCatalog.restore(); check(!field('source').value, 'restoring a source instance invalidates the replacement selection');
    field('source').value = 'generator'; field('source').dispatchEvent(new Event('change', { bubbles:true }));
    check(!action('start').disabled, 'an explicit valid source selection restores simulated recording'); window.confirm = previous;
  }
  const confirm = window.confirm; window.confirm = () => false; action('start').click(); check(controls.textContent.includes('acquisition declined') && !cell.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'denied review leaves the document unchanged');
  window.confirm = () => true; field('duration').value = '5'; action('start').click();
  await wait(() => /[1-9][0-9]* samples per channel/.test(controls.querySelector('[data-wav-recording="status"]').textContent), 'samples before stop'); action('stop').click();
  await wait(() => !action('apply').disabled, 'stopped recording review'); action('cancel').click(); await wait(() => !action('start').disabled, 'stopped recording discarded');
  check(!cell.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'stop and discard preserve the document');
  action('start').click(); await wait(() => !action('cancel').disabled, 'active recording cancellation'); action('cancel').click(); await wait(() => !action('start').disabled, 'active recording cancelled');
  check(!cell.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'cancelling an active acquisition preserves the document');
  field('duration').value = '0.04'; window.confirm = () => true; action('start').click();
  await pause(100); await wait(() => !action('apply').disabled, 'completed simulated recording: ' + controls.textContent + ' active=' + Boolean(window.activeCell?.contains(cell.querySelector('[data-nv-wav-editor]'))) + ' state=' + window.NodevisionState.currentMode); window.confirm = confirm;
  check(controls.textContent.includes('samples per channel'), 'review reports the acquired sample count');
  await wait(() => controls.querySelector('[data-wav-recording="preview"]').textContent.includes('channel 1 peak'), 'bounded waveform preview');
  check(controls.querySelector('[data-wav-recording="preview"]').textContent.includes('320 samples/channel'), 'bounded preview reports channel activity from the acquired signal');
  action('apply').click(); const preview = () => cell.querySelector('audio').src;
  check(window.NodevisionState.fileIsDirty, 'applying with Layers focused publishes the active WAV dirty state');
  let bytes = new Uint8Array(await (await fetch(preview())).arrayBuffer()); check(bytes.length > 44, 'Apply commits generated samples');
  action('undo').click(); check((await (await fetch(preview())).arrayBuffer()).byteLength === 44, 'undo restores empty WAV');
  action('redo').click(); bytes = new Uint8Array(await (await fetch(preview())).arrayBuffer()); check(bytes.length > 44, 'redo restores generated samples');
  const { default: saveFile } = await import('/ToolbarCallbacks/file/saveFile.mjs');
  window.activeCell = cell; window.NodevisionState.activeEditorFilePath = 'rec7-disposable.wav';
  const digest = async data => [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map(value => value.toString(16).padStart(2, '0')).join('');
  const external = bytes.slice(); external[44] ^= 1;
  const conditionalWrite = async (data, expectedSha256) => fetch('/api/save', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ path:'rec7-disposable.wav', encoding:'base64', content:btoa(String.fromCharCode(...data)), expectedSha256 }) });
  check((await conditionalWrite(external, await digest(originalDisk))).ok, 'independent writer changes the WAV revision');
  window.confirm = () => false; let conflict = false; try { await window.saveWYSIWYGFile(); } catch (error) { conflict = error.code === 'REVISION_CONFLICT'; } finally { window.confirm = confirm; }
  check(conflict && cell.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'stale WAV save retains the local edit and reports a revision conflict');
  check((await conditionalWrite(originalDisk, await digest(external))).ok, 'disposable external revision is restored conditionally');
  check(await saveFile({ path: 'rec7-disposable.wav', graphicalEditor: true }), 'production save completed');
  const disk = new Uint8Array(await (await fetch('/Notebook/rec7-disposable.wav?rec7', { cache: 'no-store' })).arrayBuffer());
  check(bytes.length === disk.length && bytes.every((value, i) => value === disk[i]), 'saved WAV bytes match the applied recording');
  cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass: 'EditorPanel', filePath: 'rec7-disposable.wav' });
  await wait(() => cell.textContent.includes('Simulated recording available'), 'reopened WAV');
  check((await (await fetch('/Notebook/rec7-disposable.wav?reopened', { cache: 'no-store' })).arrayBuffer()).byteLength === bytes.length, 'recording survives close and reopen');
  await createBlankFile('', 'rec7-scope.wav', { sampleRate: 16000, channels: 2 });
  cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass: 'EditorPanel', filePath: 'rec7-scope.wav' });
  await wait(() => cell.textContent.includes('Simulated recording available'), 'scope WAV ready'); await menu('Edit', 'Record Signal');
  const scopeControls = await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]:not([hidden])'), 'scope toolbar');
  const sf = name => scopeControls.querySelector(`[data-wav-field="${name}"]`), sa = name => scopeControls.querySelector(`[data-wav-action="${name}"]`);
  sf('source').value = 'scope'; sf('source').dispatchEvent(new Event('change', { bubbles: true }));
  sf('inputChannel').value = '0,1'; sf('inputChannel').dispatchEvent(new Event('change', { bubbles: true }));
  sf('rate').value = '8000'; sf('duration').value = '0.01'; sf('frequency').value = '400'; sf('amplitude').value = '0.5'; sf('scopeScale').value = '1'; sf('scopeRateMode').value = 'preserve';
  window.confirm = () => true; sa('start').click();
  await wait(() => scopeControls.textContent.includes('Source and WAV rates differ'), 'scope timing mismatch rejection');
  check(!cell.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'scope refuses to change the source time scale implicitly');
  sf('scopeScale').value = '0.1'; sf('scopeRateMode').value = 'resample'; sa('start').click();
  await wait(() => scopeControls.textContent.includes('Source exceeds the chosen voltage scale'), 'scope clipping rejection');
  check(!cell.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'scope clipping is rejected before editing the WAV');
  sf('scopeScale').value = '1'; sa('start').click(); await wait(() => !sa('apply').disabled, 'scope acquisition review');
  if (window.__nvRec7DynamicTest) {
    window.__nvRec7TestCatalog.disconnectScope(); await wait(() => scopeControls.textContent.includes('pending samples were discarded'), 'staged scope invalidation');
    check(sa('apply').disabled && !sf('source').value && !cell.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'disconnect discards the acquired but unapplied scope result');
    window.__nvRec7TestCatalog.restore(); sf('source').value = 'scope'; sf('source').dispatchEvent(new Event('change', { bubbles:true }));
    sf('inputChannel').value = '0,1'; sf('inputChannel').dispatchEvent(new Event('change', { bubbles:true }));
    sa('start').click(); await wait(() => !sa('apply').disabled, 'scope acquisition review after reselection');
  }
  sa('apply').click();
  check(scopeControls.querySelector('[data-wav-recording="manifest-status"]').textContent.includes('manifest is available'), 'applied scope conversion has revision-bound metadata');
  const scopeBytes = new Uint8Array(await (await fetch(cell.querySelector('audio').src)).arrayBuffer());
  check(scopeBytes.length === 44 + 160 * 4, 'scope samples are resampled into two PCM channels');
  sa('undo').click(); check(scopeControls.querySelector('[data-wav-recording="manifest-status"]').textContent.includes('No imported acquisition manifest'), 'scope undo removes the association for the earlier revision');
  sa('redo').click(); check(scopeControls.querySelector('[data-wav-recording="manifest-status"]').textContent.includes('manifest is available'), 'scope redo restores the matching manifest association');
  const nativeCreate = URL.createObjectURL; URL.createObjectURL = function(blob) { if (blob.type === 'application/json') window.__nvScopeManifestBlob = blob; return nativeCreate.call(this, blob); };
  window.__nvScopeExportReady = true; await wait(() => window.__nvScopeManifestBlob, 'trusted scope manifest export');
  const manifest = JSON.parse(await window.__nvScopeManifestBlob.text()); URL.createObjectURL = nativeCreate; window.confirm = confirm;
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', scopeBytes))].map(value => value.toString(16).padStart(2, '0')).join('');
  check(manifest.wavSha256 === hash && manifest.sourceSampleRate === 8000 && manifest.destinationSampleRate === 16000 && manifest.unitsPerFullScale === 1 && manifest.synchronization === 'source-declared shared acquisition' && manifest.channels.length === 2, 'scope manifest preserves calibration, timing, shared-acquisition provenance, and exact WAV hash: ' + JSON.stringify({ manifest, hash }));
  window.activeCell = cell; window.NodevisionState.activeEditorFilePath = 'rec7-scope.wav';
  check(await saveFile({ path: 'rec7-scope.wav', graphicalEditor: true }), 'scope WAV saves through production persistence');
  cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass: 'EditorPanel', filePath: 'rec7-scope.wav' });
  await wait(() => cell.textContent.includes('Simulated recording available'), 'scope WAV reopened');
  const scopeDisk = new Uint8Array(await (await fetch('/Notebook/rec7-scope.wav?reopened', { cache: 'no-store' })).arrayBuffer());
  check(scopeDisk.length === scopeBytes.length && scopeDisk.every((value, i) => value === scopeBytes[i]), 'scope WAV reopens with the exact applied PCM');
  const scopeAudio = cell.querySelector('audio'); await wait(() => scopeAudio.duration >= .009, 'scope playback metadata'); scopeAudio.currentTime = .005;
  await menu('Edit', 'Record Signal');
  const reopenedControls = await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]:not([hidden])'), 'reopened scope toolbar');
  await wait(() => Math.abs(Number(reopenedControls.querySelector('[data-wav-field="start"]').value) - .005) < .0001, 'overwrite controls pick up audio caret');
  check(true, 'opening overwrite controls uses the current audio caret');
  check(reopenedControls.querySelector('[data-wav-recording="manifest-status"]').textContent.includes('No imported acquisition manifest'), 'reopening requires explicit manifest reattachment');
  window.__nvScopeAttachReady = true;
  await wait(() => reopenedControls.textContent.includes('Matching scope acquisition manifest attached'), 'scope manifest reattachment');
  check(reopenedControls.querySelector('[data-wav-recording="manifest-status"]').textContent.includes('manifest is available'), 'matching scope manifest reattaches to the exact reopened revision');
  if (window.__nvRec7MicFixture) {
    await createBlankFile('', 'rec7-mic.wav', { sampleRate: 48000, channels: 2 });
    cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass: 'EditorPanel', filePath: 'rec7-mic.wav' });
    await wait(() => cell.textContent.includes('Simulated recording available'), 'microphone destination ready'); await menu('Edit', 'Record Signal');
    const micControls = await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]:not([hidden])'), 'microphone handoff toolbar');
    check(micControls.textContent.includes('export a WAV from the protected instrumentation window'), 'toolbar explains the explicit protected microphone handoff');
    window.confirm = () => true; window.__nvRec7MicReady = true;
    await wait(() => micControls.textContent.includes('Released WAV imported as an undoable edit.'), 'released microphone WAV imported');
    const microphoneBytes = new Uint8Array(await (await fetch(cell.querySelector('audio').src)).arrayBuffer());
    check(microphoneBytes.length > 44 && cell.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'explicitly supplied microphone WAV samples apply as an undoable edit');
    const micSelector = await wait(() => { const selected = cell.querySelector('[aria-label="Waveform channel"]'); return selected && !selected.hidden && selected.options.length === 2 && cell.textContent.includes('Waveform ready') ? selected : null; }, 'two-channel microphone waveform preview');
    const firstChannel = micSelector.value; micSelector.selectedIndex = 1; micSelector.dispatchEvent(new Event('change', { bubbles: true }));
    check(micSelector.value !== firstChannel, 'supplied recording preview selects its second channel');
    micSelector.value = firstChannel; micSelector.dispatchEvent(new Event('change', { bubbles: true }));
    if (window.__nvRec7MicVisualCapture) { window.__nvRec7MicVisualReady = true; await new Promise(resolve => { window.__nvRec7MicVisualResume = resolve; }); }
    if (window.__nvRec7MicPlayback) {
      const audio = cell.querySelector('audio'); window.__nvMicPlaybackReady = true;
      await wait(() => audio.ended, 'browser microphone recording playback');
      check(audio.currentTime >= 4.9, 'browser audio element played the supplied five-second recording to completion');
    }
    if (window.__nvRec7MicManifest) check(micControls.querySelector('[data-wav-recording="manifest-status"]').textContent.includes('manifest is available'), 'matching microphone metadata is associated with the imported revision');
    micControls.querySelector('[data-wav-action="undo"]').click();
    const micAudio = cell.querySelector('audio'), nativePause = micAudio.pause;
    micAudio.pause = function() { micAudio.pause = nativePause; throw Error('Injected toolbar preview failure'); };
    window.__nvRec7MicFailureReady = true;
    await wait(() => micControls.textContent.includes('WAV imported, but preview could not be updated: Injected toolbar preview failure'), 'toolbar preview failure');
    check(cell.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'preview failure leaves the committed microphone import dirty');
    micControls.querySelector('[data-wav-action="undo"]').click(); micControls.querySelector('[data-wav-action="redo"]').click();
    const recoveredMic = new Uint8Array(await (await fetch(micAudio.src)).arrayBuffer());
    check(recoveredMic.length === microphoneBytes.length && recoveredMic.every((value, i) => value === microphoneBytes[i]), 'undo and redo recover the committed microphone import after preview failure');
    if (window.__nvRec7MicManifest) {
      const nativeObjectUrl = URL.createObjectURL;
      URL.createObjectURL = function(blob) { if (blob.type === 'application/json') window.__nvMicManifestBlob = blob; return nativeObjectUrl.call(this, blob); };
      window.__nvMicExportReady = true; await wait(() => window.__nvMicManifestBlob, 'trusted microphone manifest export');
      URL.createObjectURL = nativeObjectUrl;
      const exported = JSON.parse(await window.__nvMicManifestBlob.text());
      const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', microphoneBytes))].map(value => value.toString(16).padStart(2, '0')).join('');
      check(exported.wavSha256 === hash && exported.sourceManifest.kind === 'nodevision.microphone-wav-acquisition' && exported.sourceSha256 === exported.sourceManifest.wavSha256, 'microphone manifest retains source provenance and destination hash');
    }
    window.activeCell = cell; window.NodevisionState.activeEditorFilePath = 'rec7-mic.wav';
    check(await saveFile({ path: 'rec7-mic.wav', graphicalEditor: true }), 'supplied microphone WAV imports and saves through production persistence');
    cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass: 'EditorPanel', filePath: 'rec7-mic.wav' });
    await wait(() => cell.textContent.includes('Simulated recording available'), 'microphone destination reopened');
    const diskMic = new Uint8Array(await (await fetch('/Notebook/rec7-mic.wav?reopened', { cache: 'no-store' })).arrayBuffer());
    check(diskMic.length === microphoneBytes.length && diskMic.every((value, i) => value === microphoneBytes[i]), 'supplied microphone WAV reopens with the imported PCM');
    if (window.__nvRec7MicManifest) {
      await menu('Edit', 'Record Signal');
      const reopenedMicControls = await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]:not([hidden])'), 'reopened microphone toolbar');
      window.__nvMicAttachReady = true;
      await wait(() => reopenedMicControls.textContent.includes('Matching imported acquisition manifest attached'), 'microphone manifest reattachment');
      check(reopenedMicControls.querySelector('[data-wav-recording="manifest-status"]').textContent.includes('manifest is available'), 'matching microphone manifest reattaches after reopen');
    }
    window.confirm = confirm;
  }
  const editItems = await (await fetch('/ToolbarJSONfiles/editToolbar.json')).json();
  const command = editItems.find(item => item.callbackKey === 'wavRecordSignal');
  const { toolbarRowsFromItems } = await import('/Controls/ControlsMetadata.mjs');
  check(toolbarRowsFromItems('/ToolbarJSONfiles/editToolbar.json', [command])[0].id === 'wavRecordSignal', 'Control Mappings discovers the stable Record Signal callback identifier');
  const { getToolbarItemState } = await import('/panels/toolbarItemState.mjs');
  for (const [mode, file] of [['HTMLediting','a.html'], ['EPUBediting','a.epub'], ['GraphicalEditing','a.pdf'], ['MIDIediting','a.mid'], ['GraphicalEditing','a.svg'], ['SoundFamilyEditing','a.mp3']]) {
    check(!getToolbarItemState(command, { currentMode: mode, activeEditorFilePath: file }).visible, `Record Signal is unavailable for ${mode} ${file}`);
  }
  cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass: 'EditorPanel', filePath: 'rec7-unrelated.html' });
  await wait(() => window.NodevisionState.currentMode === 'HTMLediting', 'HTML editor mode');
  document.querySelector('#global-toolbar [data-heading="Edit"] > button').click(); await pause(100);
  check(![...document.querySelectorAll('[data-heading="Record Signal"] > button')].some(button => button.getClientRects().length && !button.disabled), 'actual HTML editor does not expose an active Record Signal command');
  for (const [file, ready, label] of [
    ['rec7-unrelated.epub', () => window.NodevisionState.currentMode === 'EPUBediting', 'EPUB'],
    ['rec7-unrelated.pdf', () => Boolean(cell.querySelector('[data-nv-graphical-editor-root]')?.__nvPdfWorkspace?.annotationReady), 'PDF'],
    ['rec7-unrelated.mid', () => window.NodevisionState.currentMode === 'MIDIediting' && cell.querySelector('#midi-editor-root'), 'MIDI'],
  ]) {
    cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass: 'EditorPanel', filePath: file });
    await wait(ready, `${label} editor ready`); document.querySelector('#global-toolbar [data-heading="Edit"] > button').click(); await pause(100);
    check(![...document.querySelectorAll('[data-heading="Record Signal"] > button')].some(button => button.getClientRects().length && !button.disabled), `actual ${label} editor does not expose an active Record Signal command`);
  }
  check(requests === 0, 'workflow never requests a microphone'); navigator.mediaDevices.getUserMedia = getMedia;
  return { checks, media: 'simulated sources only' };
})()

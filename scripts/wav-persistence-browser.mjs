// Nodevision/scripts/wav-persistence-browser.mjs
// Exercise a WAV editor in an authenticated production application with disposable audio.
(async () => {
  const wait = async (predicate, label) => { for (let i = 0; i < 400; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 25)); } throw Error(`Timeout: ${label}`); };
  const check = (value, label) => { if (!value) throw Error(label); checks.push(label); };
  const checks = [];
  const form = document.querySelector('#login-form'); form.elements.username.value = 'admin'; form.elements.password.value = 'admin'; form.requestSubmit();
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
  const { renderEditor } = await import('/PanelInstances/EditorPanels/GraphicalEditors/SoundFamilyEditor.mjs');
  const host = document.createElement('div'); host.style.cssText = 'width:800px;height:400px'; document.body.append(host);
  if (window.__nvWavVisualCapture) host.style.cssText += ';position:fixed;top:90px;left:10px;z-index:9999;background:white';
  let cleanup = await renderEditor('probe.wav', host);
  const action = name => host.querySelector(`[data-wav-action="${name}"]`), field = name => host.querySelector(`[data-wav-field="${name}"]`);
  await wait(() => host.textContent.includes('Simulated recording available') && [...host.querySelectorAll('button')].some(button => button.textContent === 'Record' && !button.disabled), 'WAV editor ready');
  check(host.textContent.includes('If installed, open Nodevision Instrumentation (Simulation) from the application menu'), 'WAV editor identifies the optional simulation menu entry');
  if (window.__nvWavVisualCapture) { window.__nvWavVisualReady = true; await new Promise(resolve => { window.__nvWavVisualResume = resolve; }); }
  const before = new Uint8Array(await fetch('/Notebook/probe.wav?before', { cache:'no-store' }).then(r => r.arrayBuffer()));
  [...host.querySelectorAll('button')].find(button => button.textContent === 'Record').click();
  const previousConfirm = window.confirm; window.confirm = () => true;
  window.__nvWavImportReady = true;
  await wait(() => host.textContent.includes('Released WAV imported as an undoable edit.') || host.textContent.includes('editor changed while'), 'released WAV import');
  window.confirm = previousConfirm;
  const imported = new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()));
  check(imported.some((v, i) => i >= 44 && v !== before[i]), 'explicitly selected released WAV changes the destination document');
  const importedHash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', imported))].map(v => v.toString(16).padStart(2, '0')).join('');
  if (!window.__nvNoImportManifest) {
    check(host.querySelector('[data-wav-recording="manifest-status"]').textContent.includes('manifest is available'), 'ordinary editor reports the matching imported manifest');
    window.confirm = () => true; window.__nvImportManifestReady = true;
    await wait(() => host.textContent.includes('Imported acquisition manifest exported for this WAV.'), 'imported acquisition manifest export'); window.confirm = previousConfirm;
    check(true, 'matching source acquisition metadata can be exported for the exact edited WAV');

  }
  window.confirm = () => { window.__nvImportDenied = true; return false; }; window.__nvWavDenyReady = true;
  await wait(() => window.__nvImportDenied, 'declined released WAV import'); window.confirm = previousConfirm;
  check((new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()))).every((v,i) => v === imported[i]), 'declining a released WAV import preserves the document');
  if (!window.__nvNoImportManifest) {
    window.__nvWavComplexSourceReady = true;
    await wait(() => host.textContent.includes('Manifest structure is too complex.'), 'complex scope source manifest');
    check((new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()))).every((v,i) => v === imported[i]), 'deeply nested source manifest is rejected before importing the WAV');
    window.__nvWavMismatchReady = true;
    await wait(() => host.textContent.includes('Scope manifest does not match the selected WAV.'), 'mismatched acquisition manifest');
    check((new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()))).every((v,i) => v === imported[i]), 'a mismatched source manifest is rejected without changing the WAV');
  }
  action('undo').click();
  const restored = new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()));
  check(restored.every((v, i) => v === before[i]), 'released WAV import is one undoable edit');
  if (!window.__nvNoImportManifest) {
    window.__nvManifestStaleReady = true;
    await wait(() => host.textContent.includes('No imported acquisition manifest matches the current WAV revision.'), 'stale imported acquisition manifest');
    check(true, 'an imported acquisition manifest cannot be exported for a different revision');
  }
  action('redo').click();
  if (!window.__nvNoImportManifest) {
    window.confirm = () => true; window.__nvManifestRedoReady = true;
    await wait(() => host.textContent.includes('Imported acquisition manifest exported for this WAV.'), 'redo imported acquisition manifest'); window.confirm = previousConfirm;
    check(true, 'redo restores the import manifest for the matching WAV revision');
    host.querySelector('[data-wav-recording="status"]').textContent = 'Waiting for another import.';
    window.confirm = () => true; window.__nvSecondImportReady = true;
    await wait(() => host.querySelector('[data-wav-recording="status"]').textContent.includes('Released WAV imported as an undoable edit.'), 'second import without a manifest');
    check(host.querySelector('[data-wav-recording="manifest-status"]').textContent.includes('No imported acquisition manifest'), 'an unaccompanied import has no matching manifest');
    window.__nvSecondManifestStaleReady = true;
    await wait(() => host.querySelector('[data-wav-recording="status"]').textContent.includes('No imported acquisition manifest matches the current WAV revision.'), 'second import rejects an unrelated manifest');
    action('undo').click(); window.__nvManifestUndoReady = true;
    await wait(() => host.querySelector('[data-wav-recording="status"]').textContent.includes('Imported acquisition manifest exported for this WAV.'), 'undo restores imported acquisition manifest'); window.confirm = previousConfirm;
    check((new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()))).every((v,i) => v === imported[i]), 'undo after an unaccompanied import restores the preceding WAV and its manifest');
    check(host.querySelector('[data-wav-recording="manifest-status"]').textContent.includes('manifest is available'), 'undo restores the matching manifest status');
  }
  if (!window.__nvNoImportManifest) {
    const createUrl = URL.createObjectURL, revokeUrl = URL.revokeObjectURL, audioElement = host.querySelector('audio'), previousSrc = audioElement.getAttribute('src'), pause = audioElement.pause, revoked = []; let failedUrl;
    URL.createObjectURL = function(blob) { const url = createUrl.call(this, blob); if (blob.type === 'audio/wav') failedUrl = url; if (blob.type === 'application/json') window.__nvFailureManifestBlob = blob; return url; };
    URL.revokeObjectURL = function(url) { revoked.push(url); return revokeUrl.call(this, url); };
    audioElement.pause = function() { audioElement.pause = pause; throw Error('Injected WAV preview failure'); };
    window.confirm = () => true; window.__nvFailureImportReady = true;
    await wait(() => host.textContent.includes('Injected WAV preview failure'), 'injected import preview failure');
    check(host.textContent.includes('WAV imported, but preview could not be updated'), 'preview failure reports that the import already committed');
    check(host.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'import remains dirty after a preview failure');
    check(Boolean(failedUrl) && revoked.includes(failedUrl) && audioElement.getAttribute('src') === previousSrc, 'failed preview revokes its new URL and preserves the previous audio source');
    window.__nvFailureManifestReady = true;
    await wait(() => Boolean(window.__nvFailureManifestBlob), 'manifest for import after preview failure');
    const failureManifest = JSON.parse(await window.__nvFailureManifestBlob.text());
    check(failureManifest.wavSha256 === importedHash && failureManifest.sourceManifest?.wavSha256 === failureManifest.sourceSha256, 'a preview failure preserves the committed revision and its matching source manifest');
    URL.createObjectURL = createUrl; URL.revokeObjectURL = revokeUrl; window.confirm = previousConfirm; action('undo').click();
    check((new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()))).every((v,i) => v === imported[i]), 'undo recovers the preceding WAV after an import preview failure');
    await wait(() => host.textContent.includes('Waveform ready'), 'waveform ready before async failure injection');
    const canvas = host.querySelector('canvas'), width = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'width');
    Object.defineProperty(canvas, 'width', { configurable:true, get() { return width.get.call(this); }, set() { delete this.width; throw Error('Injected async waveform failure'); } });
    window.confirm = () => true; window.__nvAsyncFailureImportReady = true;
    await wait(() => host.textContent.includes('WAV preview could not be updated: Injected async waveform failure'), 'asynchronous waveform failure');
    check(host.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'asynchronous preview failure leaves the import dirty');
    window.__nvFailureManifestBlob = null; URL.createObjectURL = function(blob) { if (blob.type === 'application/json') window.__nvFailureManifestBlob = blob; return createUrl.call(this, blob); };
    window.__nvAsyncFailureManifestReady = true; await wait(() => Boolean(window.__nvFailureManifestBlob), 'manifest after asynchronous waveform failure');
    const asyncFailureManifest = JSON.parse(await window.__nvFailureManifestBlob.text());
    check(asyncFailureManifest.wavSha256 === importedHash && asyncFailureManifest.sourceManifest?.wavSha256 === asyncFailureManifest.sourceSha256, 'asynchronous preview failure retains the matching acquisition manifest');
    URL.createObjectURL = createUrl; window.confirm = previousConfirm; action('undo').click();
    check((new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()))).every((v,i) => v === imported[i]), 'undo recovers the preceding WAV after an asynchronous preview failure');
  }
  const originalConcurrentRead = File.prototype.arrayBuffer, concurrentReads = [];
  File.prototype.arrayBuffer = function() { const selected = this; return new Promise(resolve => concurrentReads.push(async () => resolve(await originalConcurrentRead.call(selected)))); };
  field('mode').value = 'append'; host.querySelector('[data-wav-recording="status"]').textContent = 'Waiting for overlapping imports.'; window.confirm = () => true; window.__nvConcurrentImportReady = true;
  await wait(() => concurrentReads.length === 2, 'both overlapping import reads');
  await concurrentReads[1](); await wait(() => host.querySelector('[data-wav-recording="status"]').textContent.includes('Released WAV imported as an undoable edit.'), 'second overlapping import');
  const concurrentResult = new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()));
  await concurrentReads[0](); await wait(() => host.querySelector('[data-wav-recording="status"]').textContent.includes('WAV editor changed while the import was being read.'), 'stale overlapping import');
  File.prototype.arrayBuffer = originalConcurrentRead; window.confirm = previousConfirm;
  const afterStaleImport = new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()));
  check(concurrentResult.length === imported.length + window.__nvImportedFrames * 4 && imported.slice(44).every((v,i) => concurrentResult[44+i] === v) && afterStaleImport.length === concurrentResult.length && afterStaleImport.every((v,i) => v === concurrentResult[i]), 'only the first completed overlapping import commits, preserving preceding samples');
  action('undo').click(); check((new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()))).every((v,i) => v === imported[i]), 'overlapping import creates only one undoable edit');
  let api = host.querySelector('[data-nv-wav-editor]').__nvWavApi;
  check(await api.save(), 'released WAV import saves through revision-aware persistence');
  cleanup(); host.innerHTML = ''; cleanup = await renderEditor('probe.wav', host);
  await wait(() => host.textContent.includes('Simulated recording available'), 'imported WAV reopen');
  check((new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()))).every((v,i) => v === imported[i]), 'imported WAV survives closing and reopening');
  if (!window.__nvNoImportManifest) {
    [...host.querySelectorAll('button')].find(button => button.textContent === 'Record').click();
    window.__nvReattachInvalidReady = true;
    await wait(() => host.textContent.includes('Imported acquisition manifest is not valid JSON.'), 'invalid reopened WAV manifest');
    window.__nvReattachOversizedReady = true;
    await wait(() => host.textContent.includes('Imported acquisition manifest exceeds the size limit.'), 'oversized reopened WAV manifest');
    window.__nvReattachComplexReady = true;
    await wait(() => host.textContent.includes('Manifest structure is too complex.'), 'complex reopened WAV manifest');
    window.__nvReattachUnsupportedReady = true;
    await wait(() => host.textContent.includes('Unsupported imported acquisition manifest.'), 'unsupported reopened WAV manifest');
    check(true, 'malformed, oversized, deeply nested and unsupported ordinary manifests are rejected before association');
    window.__nvReattachMismatchReady = true;
    await wait(() => host.textContent.includes('Imported acquisition manifest does not match the current WAV.'), 'mismatched reopened WAV manifest');
    check(!host.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'mismatched reattachment leaves the reopened WAV unchanged');
    const text = File.prototype.text; File.prototype.text = function() { const file = this; return new Promise(resolve => { window.__nvReleaseOrdinaryManifest = async () => resolve(await text.call(file)); }); };
    window.__nvReattachDelayReady = true; await wait(() => Boolean(window.__nvReleaseOrdinaryManifest), 'held ordinary manifest read');
    await host.querySelector('[data-nv-wav-editor]').__nvWavApi.reload(); await window.__nvReleaseOrdinaryManifest(); File.prototype.text = text;
    await wait(() => host.textContent.includes('WAV editor changed while reading the manifest.'), 'late ordinary manifest rejection');
    check(!host.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'late ordinary manifest cannot attach to a replacement WAV');
    const digest = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = (...args) => { crypto.subtle.digest = digest; return new Promise(resolve => { window.__nvReleaseOrdinaryDigest = async () => resolve(await digest(...args)); }); };
    host.querySelector('[data-wav-recording="status"]').textContent = 'Waiting for manifest hash.'; window.__nvReattachDigestReady = true;
    await wait(() => Boolean(window.__nvReleaseOrdinaryDigest), 'held ordinary manifest hash');
    await host.querySelector('[data-nv-wav-editor]').__nvWavApi.reload(); await window.__nvReleaseOrdinaryDigest();
    await wait(() => host.querySelector('[data-wav-recording="status"]').textContent.includes('WAV editor changed while reading the manifest.'), 'late ordinary manifest hash rejection');
    check(!host.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty(), 'late ordinary manifest hashing cannot attach to a replacement WAV');
    window.__nvReattachReady = true;
    await wait(() => host.textContent.includes('Matching imported acquisition manifest attached to this revision'), 'reattachment after WAV reopen');
    check(host.textContent.includes('its contents are not authenticated'), 'reattached ordinary-editor manifest is identified as unauthenticated');
    let firstManifest = true; File.prototype.text = function() { const file = this; if (firstManifest) { firstManifest = false; return new Promise(resolve => { window.__nvReleaseOlderOrdinaryManifest = async () => resolve(await text.call(file)); }); } return text.call(file); };
    host.querySelector('[data-wav-recording="status"]').textContent = 'Waiting for newer manifest.'; window.__nvConcurrentManifestReady = true;
    await wait(() => Boolean(window.__nvReleaseOlderOrdinaryManifest), 'held older ordinary manifest');
    await wait(() => host.querySelector('[data-wav-recording="status"]').textContent.includes('Matching imported acquisition manifest attached'), 'newer ordinary manifest');
    await window.__nvReleaseOlderOrdinaryManifest(); File.prototype.text = text;
    const createUrl = URL.createObjectURL; URL.createObjectURL = function(blob) { if (blob.type === 'application/json') window.__nvReattachedManifestBlob = blob; return createUrl.call(this, blob); };
    window.confirm = () => true; window.__nvReattachExportReady = true;
    await wait(() => Boolean(window.__nvReattachedManifestBlob), 'reattached ordinary-editor manifest export');
    const metadata = JSON.parse(await window.__nvReattachedManifestBlob.text());
    check(metadata.wavSha256 === importedHash && metadata.sourceSha256 === metadata.sourceManifest?.wavSha256 && metadata.testSelection === 'newer', 'reattached ordinary manifest matches the reopened WAV and a late older selection cannot replace it');
    crypto.subtle.digest = (...args) => { crypto.subtle.digest = digest; return new Promise(resolve => { window.__nvReleaseOlderOrdinaryDigest = async () => resolve(await digest(...args)); }); };
    host.querySelector('[data-wav-recording="status"]').textContent = 'Waiting for newer manifest.'; window.__nvConcurrentDigestReady = true;
    await wait(() => Boolean(window.__nvReleaseOlderOrdinaryDigest), 'held older ordinary manifest hash');
    await wait(() => host.querySelector('[data-wav-recording="status"]').textContent.includes('Matching imported acquisition manifest attached'), 'newer ordinary manifest during older hashing');
    await window.__nvReleaseOlderOrdinaryDigest(); window.__nvReattachedManifestBlob = null; window.__nvDigestExportReady = true;
    await wait(() => Boolean(window.__nvReattachedManifestBlob), 'manifest export after overlapping hashes');
    check(JSON.parse(await window.__nvReattachedManifestBlob.text()).testSelection === 'newer', 'a late older manifest hash cannot replace a newer ordinary selection');
    for (let branch = 1; branch <= 3; branch++) {
      if (branch === 3) {
        host.querySelector('[data-wav-recording="status"]').textContent = 'Waiting for reattachment.'; window.__nvBranchReattachReady = true;
        await wait(() => host.querySelector('[data-wav-recording="status"]').textContent.includes('Matching imported acquisition manifest attached'), 'manifest reattachment before branch');
      }
      host.querySelector('[data-wav-recording="status"]').textContent = 'Waiting for branch import.'; window.__nvBranchImportReady = branch;
      await wait(() => host.querySelector('[data-wav-recording="status"]').textContent.includes('Released WAV imported as an undoable edit.'), 'branch import'); action('undo').click();
    }
    window.__nvReattachedManifestBlob = null; window.__nvBranchExportReady = true;
    await wait(() => Boolean(window.__nvReattachedManifestBlob), 'manifest export after branch edits');
    check(JSON.parse(await window.__nvReattachedManifestBlob.text()).testSelection === 'newer', 'a recently reattached ordinary manifest survives branching edits and undo');
    URL.createObjectURL = createUrl; window.confirm = previousConfirm;
  }
  const nativeRead = File.prototype.arrayBuffer;
  File.prototype.arrayBuffer = function() { const selected = this; return new Promise(resolve => { window.__nvWavReleaseRead = async () => resolve(await nativeRead.call(selected)); }); };
  window.__nvWavStaleReady = true;
  await wait(() => window.__nvWavReleaseRead, 'held released WAV read');
  cleanup(); host.innerHTML = ''; cleanup = await renderEditor('probe.wav', host);
  await wait(() => host.textContent.includes('Simulated recording available'), 'replacement WAV owner');
  await window.__nvWavReleaseRead(); File.prototype.arrayBuffer = nativeRead; await new Promise(resolve => setTimeout(resolve, 50));
  check(!host.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty() && (new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()))).every((v,i) => v === imported[i]), 'a late imported file cannot mutate a replacement editor owner');
  field('mode').value = 'append'; field('start').value = '999'; window.confirm = () => true; window.__nvWavAppendReady = true;
  await wait(() => host.textContent.includes('Released WAV imported as an undoable edit.'), 'released WAV append'); window.confirm = previousConfirm;
  const appended = new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()));
  check(appended.length === imported.length + window.__nvImportedFrames * 4 && imported.slice(44).every((v,i) => appended[44+i] === v), 'append preserves every prior sample and ignores the overwrite start field');
  action('undo').click(); check((new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()))).every((v,i) => v === imported[i]), 'appended released segment can be undone');
  let reset = ''; for (const byte of before) reset += String.fromCharCode(byte);
  const resetResponse = await fetch('/api/save', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ path:'probe.wav', content:btoa(reset), encoding:'base64', mimeType:'audio/wav' }) });
  check(resetResponse.ok, 'fixture restores its disposable original WAV');
  api = host.querySelector('[data-nv-wav-editor]').__nvWavApi; await api.reload();
  [...host.querySelectorAll('button')].find(button => button.textContent === 'Record').click();
  field('mode').value = 'overwrite'; field('start').value = '0.02'; field('duration').value = '0.04'; window.confirm = () => true; action('start').click(); window.confirm = previousConfirm;
  await wait(() => host.textContent.includes('Simulated acquisition'), 'capture started');
  await new Promise(resolve => setTimeout(resolve, 20)); action('stop').click();
  await wait(() => !action('apply').disabled, 'capture review'); action('apply').click();
  check(api.isDirty(), 'recording marks the owning editor dirty');
  const unsaved = new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()));
  const offset = 44 + 960 * 4;
  check(unsaved.slice(0, offset).every((v, i) => v === before[i]), 'overwrite retains preceding PCM');
  check(unsaved.some((v, i) => i >= offset && (i - 44) % 4 < 2 && v !== before[i]), 'recording changes destination PCM');
  check(unsaved.every((v, i) => i < 44 || (i - 44) % 4 < 2 || v === before[i]), 'unmapped stereo channel is unchanged');
  const originalFetch = window.fetch;
  window.fetch = (url, options) => String(url) === '/api/save' ? Promise.resolve(new Response(JSON.stringify({ code:'PERSISTENCE_METADATA_UNAVAILABLE', error:'Metadata cannot be preserved.' }), { status:409, headers:{'Content-Type':'application/json'} })) : originalFetch(url, options);
  let rejected = false; try { await api.save(); } catch { rejected = true; } finally { window.fetch = originalFetch; }
  check(rejected && api.isDirty(), 'failed save retains dirty recording');
  check((new Uint8Array(await fetch('/Notebook/probe.wav?failed', { cache:'no-store' }).then(r => r.arrayBuffer()))).every((v,i) => v === before[i]), 'failed save preserves original bytes');
  check(await api.save(), 'production persistence saves recording');
  let saved = new Uint8Array(await fetch('/Notebook/probe.wav?saved', { cache:'no-store' }).then(r => r.arrayBuffer()));
  check(saved.length === unsaved.length && saved.every((v,i) => v === unsaved[i]), 'production persisted PCM matches editor snapshot');
  [...host.querySelectorAll('button')].find(button => button.textContent === 'Record').click();
  field('start').value = '0.04'; field('duration').value = '0.04'; window.confirm = () => true; action('start').click(); window.confirm = previousConfirm;
  await wait(() => host.textContent.includes('Simulated acquisition'), 'second capture started');
  await new Promise(resolve => setTimeout(resolve, 20)); action('stop').click();
  await wait(() => !action('apply').disabled, 'second capture review'); action('apply').click();
  const local = new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()));
  let encoded = ''; for (const byte of before) encoded += String.fromCharCode(byte);
  const external = await fetch('/api/save', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ path:'probe.wav', content:btoa(encoded), encoding:'base64', mimeType:'audio/wav' }) });
  check(external.ok, 'independent writer replaces WAV');
  const confirm = window.confirm, prompt = window.prompt; window.confirm = () => false;
  try {
    let conflict = false; try { await api.save(); } catch { conflict = true; }
    const current = new Uint8Array(await fetch('/Notebook/probe.wav?external', { cache:'no-store' }).then(r => r.arrayBuffer()));
    check(conflict && api.isDirty() && current.every((byte, index) => byte === before[index]), 'stale WAV save retains the external bytes and local edit');
    window.confirm = () => true; window.prompt = () => 'wav-conflict-copy.wav';
    let copied = false; try { await api.save(); } catch { copied = true; }
    const copy = new Uint8Array(await fetch('/Notebook/wav-conflict-copy.wav', { cache:'no-store' }).then(r => r.arrayBuffer()));
    check(copied && api.isDirty() && copy.length === local.length && copy.every((byte, index) => byte === local[index]), 'WAV conflict copy persists local samples without replacing the source');
    let choices = [false, true]; window.confirm = () => choices.shift() ?? false;
    check(await api.save() && !api.isDirty(), 'explicit WAV overwrite resolves the real conflict');
  } finally { window.confirm = confirm; window.prompt = prompt; }
  saved = new Uint8Array(await fetch('/Notebook/probe.wav?resolved', { cache:'no-store' }).then(r => r.arrayBuffer()));
  check(saved.length === local.length && saved.every((byte, index) => byte === local[index]), 'resolved WAV contains the captured samples');
  cleanup(); host.innerHTML = ''; cleanup = await renderEditor('probe.wav', host);
  await wait(() => host.textContent.includes('Simulated recording available'), 'WAV reopen');
  check((new Uint8Array(await fetch(host.querySelector('audio').src).then(r => r.arrayBuffer()))).every((v,i) => v === saved[i]), 'WAV editor reopens saved bytes');
  cleanup(); host.remove();
  return { checks, byteLength: saved.length, importedHash };
})()

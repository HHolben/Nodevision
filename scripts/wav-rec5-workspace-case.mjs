// Nodevision/scripts/wav-rec5-workspace-case.mjs
// This browser expression exercises simulated WAV transactions through the real workspace and persistence server.
(async () => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms)), checks = [];
  const check = (value, message) => { if (!value) throw Error(message); checks.push(message); };
  const wait = async (fn, label) => { for (let i = 0; i < 400; i++) { if (fn()) return; await pause(25); } throw Error(`Timeout: ${label}`); };
  const form = document.querySelector('#login-form'); form.elements.username.value = 'admin'; form.elements.password.value = 'admin'; form.requestSubmit();
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
  const { createBlankFile } = await import('/TemplateSystem/TemplateApi.mjs');
  const created = await createBlankFile('', 'rec5-disposable.wav', { sampleRate: 8000, channels: 1 });
  check(created.path === 'rec5-disposable.wav', 'created empty PCM16 WAV through production create route');
  const workspace = await import('/panels/workspace.mjs');
  let cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass: 'EditorPanel', filePath: created.path });
  await wait(() => cell.textContent.includes('Simulated recording available'), 'WAV editor ready');
  const getMedia = navigator.mediaDevices.getUserMedia; let microphoneRequests = 0;
  navigator.mediaDevices.getUserMedia = () => { microphoneRequests++; throw Error('Unexpected microphone request'); };
  const buttons = () => [...cell.querySelectorAll('button')];
  buttons().find(button => button.textContent === 'Record').click();
  const field = name => cell.querySelector(`[data-wav-field="${name}"]`), action = name => cell.querySelector(`[data-wav-action="${name}"]`);
  check(field('shape').value === 'sine', 'production Record selects simulated sine');
  field('duration').value = '0.04'; action('start').click(); await wait(() => !action('apply').disabled, 'recording review');
  action('apply').click(); const preview = () => cell.querySelector('audio').src;
  let bytes = new Uint8Array(await (await fetch(preview())).arrayBuffer()); check(bytes.length > 44, 'Apply updates committed waveform bytes');
  action('undo').click(); check((await (await fetch(preview())).arrayBuffer()).byteLength === 44, 'undo restores empty document');
  action('redo').click(); bytes = new Uint8Array(await (await fetch(preview())).arrayBuffer()); check(bytes.length > 44, 'redo restores recording');
  const { default: saveFile } = await import('/ToolbarCallbacks/file/saveFile.mjs');
  window.activeCell = cell; window.NodevisionState.activeEditorFilePath = created.path;
  check(await saveFile({ path: created.path, graphicalEditor: true }), 'normal Save uses production persistence');
  const fetchDisk = async () => new Uint8Array(await (await fetch(`/Notebook/${created.path}?v=${Date.now()}`, { cache: 'no-store' })).arrayBuffer());
  const saved = await fetchDisk(); check(saved.length === bytes.length && saved.every((value, index) => value === bytes[index]), 'saved bytes match recording');
  cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass: 'EditorPanel', filePath: created.path });
  await wait(() => cell?.textContent.includes('Simulated recording available'), 'reopened WAV');
  check((await fetchDisk()).length === bytes.length, 'close and reopen retained recorded WAV');
  const external = saved.slice(); external[44] ^= 1;
  const { documentRevision } = await import('/utils/documentRevision.mjs');
  const writeExternal = async (content, expected) => fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: created.path, encoding: 'base64', content: btoa(String.fromCharCode(...content)), expectedSha256: expected }) });
  check((await writeExternal(external, await documentRevision(saved.buffer))).ok, 'another save changes the real file');
  const previousConfirm = window.confirm; window.confirm = () => false; let conflict = false;
  try { await window.saveWYSIWYGFile(); } catch (error) { conflict = error.code === 'REVISION_CONFLICT'; } finally { window.confirm = previousConfirm; }
  check(conflict && (await fetchDisk())[44] === external[44], 'recording save detects production revision conflict');
  check((await writeExternal(saved, await documentRevision(external.buffer))).ok, 'external fixture restored without overwriting an unknown revision');
  const replacement = cell.querySelector('input[type=file]'), dt = new DataTransfer(); dt.items.add(new File([saved], 'replacement.wav', { type: 'audio/wav' })); replacement.files = dt.files; replacement.dispatchEvent(new Event('change'));
  await wait(() => cell.textContent.includes('Ready to replace'), 'replacement ready');
  check((await writeExternal(external, await documentRevision(saved.buffer))).ok, 'external change before replacement');
  window.confirm = () => false; let replacementConflict = false;
  try { await window.saveWYSIWYGFile(); } catch (error) { replacementConflict = error.code === 'REVISION_CONFLICT'; } finally { window.confirm = previousConfirm; }
  check(replacementConflict && cell.textContent.includes('Ready to replace') && (await fetchDisk())[44] === external[44], 'replacement save detects production revision conflict');
  check((await writeExternal(saved, await documentRevision(external.buffer))).ok, 'restore disposable recorded WAV');
  const audio = cell.querySelector('audio'); audio.muted = true; await audio.play(); check(!audio.paused, 'muted playback starts after reopen'); audio.pause();
  buttons().find(button => button.textContent === 'Clear replacement').click();
  buttons().find(button => button.textContent === 'Record').click(); field('duration').value = '2'; action('start').click();
  await wait(() => !action('cancel').disabled, 'recording can be discarded'); action('cancel').click(); await wait(() => !action('start').disabled, 'recording discarded');
  check((await fetchDisk()).every((value, index) => value === saved[index]), 'discarded acquisition leaves the saved file unchanged');
  field('duration').value = '10'; action('start').click(); await wait(() => !action('stop').disabled, 'recording active before disposal');
  const oldCell = cell;
  await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass: 'EditorPanel', filePath: created.path });
  await pause(50); check(!oldCell.isConnected && (await fetchDisk()).every((value, index) => value === saved[index]), 'editor disposal cancels recording without changing the saved file');
  check(microphoneRequests === 0, 'simulated workspace workflow made no microphone request'); navigator.mediaDevices.getUserMedia = getMedia;
  return { checks, media: 'simulation only', persistence: 'production server, disposable Notebook', audibleOutput: 'not tested; playback muted' };
})()

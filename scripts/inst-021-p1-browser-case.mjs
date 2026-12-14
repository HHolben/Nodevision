// Nodevision/scripts/inst-021-p1-browser-case.mjs
// This browser expression exercises the ordinary WAV editor's protected handoff.
(async () => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (fn, label) => { for (let i = 0; i < 600; i++) { const value = fn(); if (value) return value; await pause(25); } throw Error(`Timeout: ${label}`); };
  const check = (value, label) => { if (!value) throw Error(label); };
  const login = document.querySelector('#login-form'); login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'login');
  await (await import('/panels/createToolbar.mjs')).createToolbar();
  await (await import('/TemplateSystem/TemplateApi.mjs')).createBlankFile('', 'p1-handoff.wav', { sampleRate: 8000, channels: 1 });
  const workspace = await import('/panels/workspace.mjs'), manager = await workspace.replaceWorkspaceWithPanel('FileManager', { panelClass: 'InfoPanel' });
  const file = await wait(() => [...manager.querySelectorAll('#file-list a.file')].find(item => item.dataset.fullPath?.endsWith('p1-handoff.wav')), 'WAV file'); file.click();
  await wait(() => String(window.NodevisionState?.selectedFile || '').endsWith('p1-handoff.wav'), 'WAV selection');
  const menu = async (parent, name) => { document.querySelector(`#global-toolbar [data-heading="${parent}"] > button`).click(); await pause(40); (await wait(() => document.querySelector(`[data-heading="${name}"] > button`), name)).click(); };
  await menu('Edit', 'Graphical Editing'); const cell = await wait(() => [...document.querySelectorAll('.panel-cell')].find(item => item.querySelector('[data-nv-wav-editor]')), 'WAV editor');
  await wait(() => cell.textContent.includes('Recording inputs available'), 'WAV loaded'); await menu('Edit', 'Record Signal');
  const controls = await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]:not([hidden])'), 'recording controls');
  const field = name => controls.querySelector(`[data-wav-field="${name}"]`), action = name => controls.querySelector(`[data-wav-action="${name}"]`);
  await wait(() => [...field('source').options].some(option => option.value === 'protected-microphone'), 'protected microphone');
  field('source').value = 'protected-microphone'; field('source').dispatchEvent(new Event('change', { bubbles: true }));
  field('rate').value = '8000'; field('duration').value = '.016'; field('mode').value = 'append';
  const original = window.confirm; window.confirm = () => true; action('start').click();
  await wait(() => !action('apply').disabled, 'released recording'); window.confirm = original;
  await wait(() => controls.querySelector('[data-wav-recording="preview"]').textContent.includes('128 samples/channel'), 'released preview');
  action('apply').click(); const audio = () => cell.querySelector('audio').src;
  let bytes = new Uint8Array(await (await fetch(audio())).arrayBuffer()); check(bytes.length === 300, '128-frame recording was applied');
  action('undo').click(); check((await (await fetch(audio())).arrayBuffer()).byteLength === 44, 'undo');
  action('redo').click(); bytes = new Uint8Array(await (await fetch(audio())).arrayBuffer()); check(bytes.length === 300, 'redo');
  const { default: save } = await import('/ToolbarCallbacks/file/saveFile.mjs'); window.activeCell = cell; window.NodevisionState.activeEditorFilePath = 'p1-handoff.wav';
  check(await save({ path: 'p1-handoff.wav', graphicalEditor: true }), 'save');
  const disk = new Uint8Array(await (await fetch('/Notebook/p1-handoff.wav?handoff', { cache: 'no-store' })).arrayBuffer()); check(bytes.every((value, index) => value === disk[index]), 'saved bytes');
  const reopened = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass: 'EditorPanel', filePath: 'p1-handoff.wav' });
  await wait(() => reopened.textContent.includes('Recording inputs available'), 'reopened WAV');
  const reloaded = new Uint8Array(await (await fetch('/Notebook/p1-handoff.wav?reopened', { cache: 'no-store' })).arrayBuffer()); check(reloaded.length === bytes.length && reloaded.every((value, index) => value === bytes[index]), 'reopened bytes');
  return { checks: ['protected proposal', 'released preview', 'Apply', 'undo', 'redo', 'save', 'reopen'] };
})()

// Nodevision/scripts/inst021-p2/browser-case.mjs
// This browser expression exercises the ordinary WAV editor's protected handoff.
(async () => {
  const name = globalThis.__nvP2SuccessName;
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (fn, label) => { for (let i = 0; i < 14400; i++) { const value = fn(); if (value) return value; await pause(25); } throw Error(`Timeout: ${label}`); };
  const check = (value, label) => { if (!value) throw Error(label); };
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'login');
  await (await import('/panels/createToolbar.mjs')).createToolbar();
  await (await import('/TemplateSystem/TemplateApi.mjs')).createBlankFile('', name, { sampleRate: 48000, channels: 2 });
  const workspace = await import('/panels/workspace.mjs'), manager = await workspace.replaceWorkspaceWithPanel('FileManager', { panelClass: 'InfoPanel' });
  const file = await wait(() => [...manager.querySelectorAll('#file-list a.file')].find(item => item.dataset.fullPath?.endsWith(name)), 'WAV file'); file.click();
  await wait(() => String(window.NodevisionState?.selectedFile || '').endsWith(name), 'WAV selection');
  const menu = async (parent, name) => { document.querySelector(`#global-toolbar [data-heading="${parent}"] > button`).click(); await pause(40); (await wait(() => document.querySelector(`[data-heading="${name}"] > button`), name)).click(); };
  await menu('Edit', 'Graphical Editing'); const cell = await wait(() => [...document.querySelectorAll('.panel-cell')].find(item => item.querySelector('[data-nv-wav-editor]')), 'WAV editor');
  await wait(() => cell.textContent.includes('Recording inputs available'), 'WAV loaded'); await menu('Edit', 'Record Signal');
  const controls = await wait(() => document.querySelector('#sub-toolbar [data-wav-recording="controls"]:not([hidden])'), 'recording controls');
  const field = name => controls.querySelector(`[data-wav-field="${name}"]`), action = name => controls.querySelector(`[data-wav-action="${name}"]`);
  await wait(() => [...field('source').options].some(option => option.value === 'protected-microphone'), 'protected microphone');
  field('source').value = 'protected-microphone'; field('source').dispatchEvent(new Event('change', { bubbles: true }));
  field('inputChannel').value = '0,1'; field('inputChannel').dispatchEvent(new Event('change', { bubbles: true }));
  field('rate').value = '48000'; field('duration').value = '5'; field('mode').value = 'append';
  action('start').click();
  await wait(() => controls.querySelector('[data-wav-recording="status"]')?.textContent.includes('Switch to the protected desktop and unlock it'), 'passive wait for protected desktop');
  check(action('apply').disabled, 'Apply must remain disabled before protected acquisition and release');
  await wait(() => !action('apply').disabled, 'released recording');
  await wait(() => controls.querySelector('[data-wav-recording="preview"]').textContent.includes('240000 samples/channel'), 'released preview');
  action('apply').click(); const audio = () => cell.querySelector('audio').src;
  let bytes = new Uint8Array(await (await fetch(audio())).arrayBuffer()); check(bytes.length === 960044, '240000-frame stereo recording was applied');
  action('undo').click(); check((await (await fetch(audio())).arrayBuffer()).byteLength === 44, 'undo');
  action('redo').click(); bytes = new Uint8Array(await (await fetch(audio())).arrayBuffer()); check(bytes.length === 960044, 'redo');
  const { default: save } = await import('/ToolbarCallbacks/file/saveFile.mjs'); window.activeCell = cell; window.NodevisionState.activeEditorFilePath = name;
  check(await save({ path: name, graphicalEditor: true }), 'save');
  const disk = new Uint8Array(await (await fetch(`/Notebook/${name}?handoff`, { cache: 'no-store' })).arrayBuffer()); check(bytes.every((value, index) => value === disk[index]), 'saved bytes');
  const reopened = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass: 'EditorPanel', filePath: name });
  await wait(() => reopened.textContent.includes('Recording inputs available'), 'reopened WAV');
  const reloaded = new Uint8Array(await (await fetch(`/Notebook/${name}?reopened`, { cache: 'no-store' })).arrayBuffer()); check(reloaded.length === bytes.length && reloaded.every((value, index) => value === bytes[index]), 'reopened bytes');
  return { checks: ['protected proposal', 'passive protected-session wait', 'released preview and digest validation', 'Apply', 'undo', 'redo', 'save', 'reopen'] };
})()

// Exercise New File and the IoT editor in the authenticated application workspace.
(async () => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (predicate, message) => { for (let i = 0; i < 500; i++) { const value = await predicate(); if (value) return value; await pause(25); } throw Error(`Timeout: ${message}`); };
  const check = (value, message) => { if (!value) throw Error(message); };
  const login = document.querySelector('#login-form');
  login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
  const { createNewFile } = await import('/TemplateSystem/NewDocumentController.mjs');
  const creation = createNewFile();
  const filename = await wait(() => document.querySelector('#nv-new-document-filename'), 'New File overlay');
  filename.value = 'LEDController.nodevision.iot.ino'; filename.dispatchEvent(new Event('input', { bubbles:true }));
  filename.closest('form').requestSubmit();
  const created = await creation;
  check(created?.path?.endsWith('LEDController.nodevision.iot.ino'), 'New File creates the IoT document');
  const workspace = await import('/panels/workspace.mjs');
  const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:created.path });
  const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext && cell.querySelector('[data-nv-graphical-editor-root]'), 'IoT editor');
  check(window.__nodevisionGraphicalEditorLastAttempt?.editorFile === 'IoTFirmwareEditor.mjs', 'compound extension loads the IoT editor');
  const button = name => [...host.querySelectorAll('button')].find(item => item.textContent === name);
  const board = [...host.querySelectorAll('label')].find(item => item.textContent.startsWith('Board')).querySelector('select');
  board.value = 'esp32-dev-module'; button('Apply board').click();
  button('Create page').click();
  const pagePanel = host.querySelector('[aria-label="Web page editor"]');
  pagePanel.querySelector('input').value = 'Production page'; button('Add heading').click();
  await wait(() => pagePanel.querySelector('iframe')?.contentDocument?.body?.textContent.includes('Production page'), 'isolated page preview');
  check(window.NodevisionState.fileIsDirty, 'graphical edits are dirty');
  check(await window.saveCurrentFile(), 'normal Save writes the IoT document');
  const saved = await fetch('/Notebook/' + created.path + '?fresh=' + Math.random(), { cache:'no-store' }).then(response => response.text());
  check(saved.includes('@nodevision-iot-v1') && saved.includes('Production page'), 'source and page saved');
  const { updateGraphicalEditor } = await import('/PanelInstances/EditorPanels/GraphicalEditor.mjs');
  await updateGraphicalEditor(created.path, { host, force:true });
  check(host.querySelector('textarea').value.includes('Production page'), 'page survives reopen');
  return { ok:true, checks:['authenticated startup', 'New File', 'editor routing', 'board and page editing', 'isolated preview', 'normal Save', 'reopen'] };
})()

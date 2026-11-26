// Nodevision/scripts/p7-toolbar-html-case.mjs
// Opens a disposable HTML document in the actual authenticated workspace graphical editor.
(async () => {
  const wait = async (check, label) => {
    for (let i = 0; i < 500; i++) {
      if (check()) return;
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    throw Error('Timeout: ' + label);
  };
  const form = document.querySelector('#login-form');
  form.elements.username.value = 'admin';
  form.elements.password.value = 'admin';
  form.requestSubmit();
  await wait(() => !document.querySelector('#app-shell').classList.contains('hidden'), 'login');
  const workspace = await import('/panels/workspace.mjs');
  const cell = await workspace.replaceWorkspaceWithPanel('FileManager', { panelClass: 'InfoPanel' });
  const tab = await window.__nvOpenPanelTab(cell, 'GraphicalEditor', 'EditorPanel', { filePath: 'fixture.html' });
  await wait(() => tab.contentElement.querySelector('[data-nv-graphical-editor-root]')?.__nvHtmlEditorContext, 'HTML editor');
  window.__p7HtmlTab = tab;
  return { opened: true, mode: window.NodevisionState.currentMode };
})()

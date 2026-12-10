// Exercise the registered SCAD editor against the production persistence worker.
(async () => {
  const checks = [], pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (ok, name) => { if (!ok) throw Error(name); checks.push(name); console.info('R1_FAMILY_CHECK', name); };
  const wait = async (fn, label) => { for (let i = 0; i < 400; i++) { const value = await fn(); if (value) return value; await pause(25); } throw Error('Timeout: ' + label); };
  try {
    const login = document.querySelector('#login-form'); login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
    await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
    const workspace = await import('/panels/workspace.mjs'), tabs = await import('/panels/panelTabs.mjs');
    const disk = file => fetch('/Notebook/' + file + '?' + Math.random(), {cache:'no-store'}).then(response => response.text());
    const outside = (file, content) => fetch('/api/save', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({path:file,content,encoding:'utf8'})});
    const open = async file => {
      const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', {panelClass:'EditorPanel', filePath:file});
      const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), file + ' host');
      const session = await wait(() => host.__nvFamilyTextContext, file + ' session');
      const editor = await wait(() => host.__nvScadEditorContext, file + ' controller');
      return {cell,host,session,editor};
    };
    const edit = (owner, title) => { const model = owner.editor.getModel(); model.metadata = {...model.metadata,title}; owner.editor.markDirty(); };
    const first = await open('probe.scad');
    check(first.editor.getModel().objects.length > 0 && (await disk('probe.scad')).includes('cube'), 'SCAD registered editor loads the original model');
    edit(first, 'toolbar'); check(first.session.isDirty() && window.NodevisionState.fileIsDirty, 'SCAD edit publishes dirty state');
    document.querySelector('#global-toolbar [data-heading="File"] > button').click(); document.querySelector('#global-toolbar [data-heading="Save File"] > button').click();
    await wait(async () => !first.session.isDirty() && (await disk('probe.scad')).includes('toolbar'), 'SCAD toolbar save');
    check(true, 'SCAD toolbar saves generated model');
    edit(first, 'shortcut'); let operation, calls = 0; const previous = window.saveCurrentFile;
    window.saveCurrentFile = (...args) => { calls++; return operation = previous(...args); };
    try { first.host.dispatchEvent(new KeyboardEvent('keydown', {key:'s',ctrlKey:true,bubbles:true,cancelable:true})); await wait(() => operation, 'SCAD shortcut'); await operation; }
    finally { window.saveCurrentFile = previous; }
    check(calls === 1 && (await disk('probe.scad')).includes('shortcut'), 'SCAD synthetic shortcut persists source');
    edit(first, 'failed'); const originalFetch = window.fetch, alert = window.alert; window.alert = () => {};
    window.fetch = (url, options) => String(url) === '/api/save' ? Promise.resolve(new Response('{}', {status:503})) : originalFetch(url, options);
    try { check(await window.saveCurrentFile() === false && first.session.isDirty() && (await disk('probe.scad')).includes('shortcut'), 'SCAD failed save preserves edits and disk'); }
    finally { window.fetch = originalFetch; window.alert = alert; }
    let release; window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => { release = () => resolve(originalFetch(url, options)); }) : originalFetch(url, options);
    try { const pending = window.saveCurrentFile(); await wait(() => release, 'SCAD held save'); edit(first, 'later'); release(); await pending; }
    finally { window.fetch = originalFetch; }
    check(first.session.isDirty() && (await disk('probe.scad')).includes('failed') && first.editor.serialize().includes('later'), 'SCAD pending save keeps later model changes');
    check(await window.saveCurrentFile() && (await disk('probe.scad')).includes('later'), 'SCAD later edit persists');
    edit(first, 'save-as'); await first.editor.save('copy.scad');
    check((await disk('copy.scad')).includes('save-as') && first.session.isDirty() && (await disk('probe.scad')).includes('later'), 'SCAD Save As creates a copy and retains owner changes');
    check((await outside('probe.scad', '// external\nsphere(33);\n')).ok, 'SCAD external replacement commits');
    const confirm = window.confirm, prompt = window.prompt; window.confirm = () => false; window.alert = () => {};
    try {
      check(await window.saveCurrentFile() === false && first.session.isDirty() && (await disk('probe.scad')).includes('sphere(33)') && first.editor.serialize().includes('save-as'), 'SCAD conflict retains both versions');
      window.confirm = () => true; window.prompt = () => 'conflict.scad'; await window.saveCurrentFile();
      check((await disk('conflict.scad')).includes('save-as') && (await disk('probe.scad')).includes('sphere(33)') && first.session.isDirty(), 'SCAD conflict copy retains both versions');
    } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; }
    const oldSave = window.saveMDFile; first.host.__nvActiveEditorCleanup(); check(await oldSave() === false, 'disposed SCAD owner cannot save');
    const reopened = await open('probe.scad'); check(reopened.editor.getModel().objects.length > 0 && (await disk('probe.scad')).includes('sphere(33)'), 'SCAD reopens the external model');
    const same = await open('same.scad'); const firstTab = same.cell.__nvPanelTabs.tabs.find(tab => tab.contentElement.contains(same.host));
    edit(same, 'first-owner'); const inactiveSave = window.saveMDFile, inactiveMetadata = window.NodevisionMetadataTools, inactiveAction = same.editor.handleToolbarAction;
    const secondTab = await window.__nvOpenPanelTab(same.cell,'GraphicalEditor','EditorPanel',{filePath:'same.scad',allowDuplicateTab:true});
    const secondHost = await wait(() => secondTab.contentElement.querySelector('[data-nv-graphical-editor-root="true"]'), 'second SCAD host');
    const secondSession = await wait(() => secondHost.__nvFamilyTextContext, 'second SCAD session');
    const second = {host:secondHost,session:secondSession,editor:secondHost.__nvScadEditorContext}; edit(second, 'second-owner');
    check(await inactiveSave() === false && !(await disk('same.scad')).includes('first-owner'), 'inactive SCAD owner cannot save');
    check(inactiveMetadata.applyMetadata({title:'forged'}) === false && inactiveAction('scadInsertCube') === false && same.editor.serialize().includes('first-owner'), 'inactive SCAD commands cannot change the old owner');
    check(await window.saveCurrentFile() && (await disk('same.scad')).includes('second-owner'), 'active SCAD owner saves');
    tabs.activatePanelTab(same.cell,firstTab.tabId);
    let releaseConflict, conflictPrompts = 0; window.confirm = () => { conflictPrompts++; return false; }; window.alert = () => {};
    window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => { releaseConflict = () => resolve(originalFetch(url, options)); }) : originalFetch(url, options);
    try {
      const pendingConflict = window.saveCurrentFile(); await wait(() => releaseConflict, 'held stale SCAD save');
      tabs.activatePanelTab(same.cell,secondTab.tabId); releaseConflict(); await pendingConflict;
      check(conflictPrompts === 0 && same.session.isDirty() && secondSession.isActive(), 'inactive SCAD conflict cannot interrupt the active owner');
    } finally { window.fetch = originalFetch; }
    tabs.activatePanelTab(same.cell,firstTab.tabId); window.confirm = () => false;
    try { check(await window.saveCurrentFile() === false && same.session.isDirty() && same.editor.serialize().includes('first-owner'), 'stale SCAD owner keeps its model'); }
    finally { window.confirm = confirm; window.alert = alert; }
    tabs.activatePanelTab(same.cell,secondTab.tabId);
    check(tabs.closePanelTab(same.cell,firstTab.tabId,{force:true}) && await inactiveSave() === false && secondSession.isActive(), 'disposing inactive SCAD owner preserves active owner');
    const invalid = await open('invalid.scad'); edit(invalid, 'invalid encoding'); const before = await fetch('/Notebook/invalid.scad').then(response => response.arrayBuffer()); window.alert = () => {};
    try { check(await window.saveCurrentFile() === false && invalid.session.isDirty(), 'SCAD invalid encoding refuses replacement'); }
    finally { window.alert = alert; }
    const after = await fetch('/Notebook/invalid.scad?fresh=' + Math.random()).then(response => response.arrayBuffer());
    check(new Uint8Array(before).every((value,index) => value === new Uint8Array(after)[index]) && before.byteLength === after.byteLength, 'SCAD invalid source bytes remain intact');
    const mixed = await open('probe.scad');
    const phpTab = await window.__nvOpenPanelTab(mixed.cell,'GraphicalEditor','EditorPanel',{filePath:'probe.php',allowDuplicateTab:true});
    const phpHost = await wait(() => phpTab.contentElement.querySelector('[data-nv-graphical-editor-root="true"]'), 'mixed PHP host');
    await wait(() => phpHost.__nvFamilyTextContext?.isActive(), 'mixed PHP owner');
    const key = new KeyboardEvent('keydown', {key:'s',bubbles:true,cancelable:true}); document.body.dispatchEvent(key);
    check(!key.defaultPrevented && await mixed.editor.exportSTL() === false, 'inactive SCAD editor cannot capture another editor keyboard or export');
    return {checks};
  } catch (error) { throw Error(`After ${checks.length} checks (last: ${checks.at(-1) || 'none'}): ${error?.stack || error}`); }
})()

// Exercise the registered MTL editor against the production persistence worker.
(async () => {
  const checks = [], pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (ok, name) => { if (!ok) throw Error(name); checks.push(name); console.info('R1_FAMILY_CHECK', name); };
  const wait = async (fn, name) => { for (let i = 0; i < 400; i++) { const x = await fn(); if (x) return x; await pause(25); } throw Error('Timeout: ' + name); };
  try {
    const login = document.querySelector('#login-form'); login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
    await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
    const workspace = await import('/panels/workspace.mjs'), tabs = await import('/panels/panelTabs.mjs');
    const disk = file => fetch('/Notebook/' + file + '?' + Math.random(), {cache:'no-store'}).then(r => r.text());
    const open = async file => {
      const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', {panelClass:'EditorPanel', filePath:file});
      const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), file + ' host');
      const session = await wait(() => host.__nvFamilyTextContext, file + ' session');
      return {cell, host, session, raw:host.querySelector('textarea')};
    };
    const edit = (input, text) => { input.value = text; input.dispatchEvent(new InputEvent('input', {bubbles:true})); };
    const outside = (file, content) => fetch('/api/save', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({path:file, content, encoding:'utf8'})});
    {
      const file = 'material.mtl', {host, session, raw} = await open(file);
      check(raw.value.includes('newmtl original'), 'MTL opens registered editor');
      edit(raw, 'newmtl toolbar\nKd 0.1 0.2 0.3\n');
      check(session.isDirty() && window.NodevisionState.fileIsDirty, 'MTL raw input publishes dirty state');
      document.querySelector('#global-toolbar [data-heading="File"] > button').click();
      document.querySelector('#global-toolbar [data-heading="Save File"] > button').click();
      await wait(async () => !session.isDirty() && (await disk(file)).includes('newmtl toolbar'), 'MTL toolbar save');
      check((await disk(file)).includes('Kd 0.1 0.2 0.3'), 'MTL toolbar saves actual raw content');
      edit(raw, 'newmtl shortcut\n'); let operation, calls = 0; const previous = window.saveCurrentFile;
      window.saveCurrentFile = (...args) => { calls++; return operation = previous(...args); };
      try { raw.dispatchEvent(new KeyboardEvent('keydown', {key:'s',ctrlKey:true,bubbles:true,cancelable:true})); await wait(() => operation, 'MTL shortcut'); await operation; }
      finally { window.saveCurrentFile = previous; }
      check(calls === 1 && (await disk(file)).includes('newmtl shortcut'), 'MTL shortcut saves actual content');
      edit(raw, 'newmtl local\n'); const oldFetch = window.fetch, alert = window.alert; window.alert = () => {};
      window.fetch = (url, options) => String(url) === '/api/save' ? Promise.resolve(new Response('{}', {status:503})) : oldFetch(url, options);
      try { check(await window.saveCurrentFile() === false && session.isDirty() && (await disk(file)).includes('shortcut'), 'MTL failed save preserves edits'); }
      finally { window.fetch = oldFetch; window.alert = alert; }
      let release; window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => {release = () => resolve(oldFetch(url, options));}) : oldFetch(url, options);
      try { const pending = window.saveCurrentFile(); await wait(() => release, 'MTL held save'); edit(raw, 'newmtl later\n'); release(); await pending; }
      finally { window.fetch = oldFetch; }
      check(session.isDirty() && raw.value.includes('later') && (await disk(file)).includes('local'), 'MTL later raw edit survives in-flight save');
      check(await window.saveCurrentFile() && (await disk(file)).includes('later'), 'MTL later raw edit saves');
      edit(raw, 'newmtl conflict\n'); check((await outside(file, 'newmtl external\n')).ok, 'MTL external writer commits');
      const confirm = window.confirm, prompt = window.prompt; window.confirm = () => false; window.alert = () => {};
      try {
        check(await window.saveCurrentFile() === false && session.isDirty() && (await disk(file)).includes('external') && raw.value.includes('conflict'), 'MTL conflict retains both versions');
        window.confirm = () => true; window.prompt = () => 'copy-' + file; await window.saveCurrentFile();
        check((await disk('copy-' + file)).includes('conflict') && (await disk(file)).includes('external') && session.isDirty(), 'MTL conflict copy preserves both versions');
      } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; }
      const save = window.saveMDFile; host.__nvActiveEditorCleanup(); check(await save() === false, 'disposed MTL owner cannot save');
    }
    {
      const file = 'material.mtl', {host, session} = await open(file);
      const name = host.querySelector('[data-name]'); edit(name, 'form-edited');
      check(session.isDirty() && await window.saveCurrentFile() && (await disk(file)).includes('newmtl form-edited'), 'MTL form mutation saves');
      host.querySelector('[data-action="add"]').click();
      check(session.isDirty(), 'MTL add action marks dirty');
      host.querySelector('[data-action="save"]').click();
      await wait(async () => !session.isDirty() && (await disk(file)).includes('newmtl Material'), 'MTL internal save');
      check(true, 'MTL internal save persists material');
    }
    {
      const file = 'same-material.mtl', {cell} = await open(file);
      const first = cell.__nvPanelTabs.tabs.find(tab => tab.contentElement.querySelector('.nv-mtl-editor'));
      const firstRaw = first.contentElement.querySelector('textarea'); edit(firstRaw, 'newmtl first\n');
      const firstSave = window.saveMDFile, firstAdd = first.contentElement.querySelector('[data-action="add"]');
      const second = await window.__nvOpenPanelTab(cell, 'GraphicalEditor', 'EditorPanel', {filePath:file, allowDuplicateTab:true});
      const secondHost = await wait(() => second.contentElement.querySelector('[data-nv-graphical-editor-root="true"]'), 'second MTL host');
      await wait(() => secondHost.__nvFamilyTextContext, 'second MTL session');
      const secondRaw = secondHost.querySelector('textarea'); edit(secondRaw, 'newmtl second\n'); firstAdd.click();
      check(await firstSave() === false && firstRaw.value.includes('first') && (await disk(file)).includes('shared'), 'inactive MTL owner cannot save or mutate');
      check(await window.saveCurrentFile() && (await disk(file)).includes('second'), 'active MTL owner saves its document');
      tabs.activatePanelTab(cell, first.tabId); const confirm = window.confirm, alert = window.alert; window.confirm = () => false; window.alert = () => {};
      try { check(await window.saveCurrentFile() === false && firstRaw.value.includes('first') && window.NodevisionState.fileIsDirty, 'stale MTL owner retains edits'); }
      finally { window.confirm = confirm; window.alert = alert; }
      tabs.activatePanelTab(cell, second.tabId);
      check(tabs.closePanelTab(cell, first.tabId, {force:true}) && await firstSave() === false && typeof window.saveMDFile === 'function', 'closing inactive MTL owner preserves active save hook');
    }
    {
      const oldFetch = window.fetch; window.fetch = (url, options) => String(url).includes('/Notebook/load-error.mtl') ? Promise.resolve(new Response('unavailable', {status:503})) : oldFetch(url, options);
      try {
        const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', {panelClass:'EditorPanel',filePath:'load-error.mtl'});
        const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), 'failed MTL host');
        await wait(() => host.textContent.includes('Load failed'), 'failed MTL read');
        check(!host.__nvFamilyTextContext && !window.saveMDFile, 'failed MTL read cannot install save hook');
      } finally { window.fetch = oldFetch; }
    }
    return {checks};
  } catch (error) { throw Error(`After ${checks.length} checks (last: ${checks.at(-1) || 'none'}): ${error?.stack || error}`); }
})()

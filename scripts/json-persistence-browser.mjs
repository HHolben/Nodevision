// Exercise the registered JSON editor against the production persistence worker.
(async () => {
  const checks = [], pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (ok, message) => { if (!ok) throw Error(message); checks.push(message); console.info('R1_FAMILY_CHECK', message); };
  const wait = async (fn, message) => { for (let i = 0; i < 400; i++) { const value = await fn(); if (value) return value; await pause(25); } throw Error('Timeout: ' + message); };
  try {
    const login = document.querySelector('#login-form'); login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
    await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
    const workspace = await import('/panels/workspace.mjs'), tabs = await import('/panels/panelTabs.mjs');
    const disk = file => fetch('/Notebook/' + file + '?' + Math.random(), {cache:'no-store'}).then(r => r.text());
    const open = async file => {
      const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', {panelClass:'EditorPanel', filePath:file});
      const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), file + ' host');
      const session = await wait(() => host.__nvFamilyTextContext, file + ' session');
      return {cell, host, session, source:host.querySelector('[data-json-source]')};
    };
    const edit = (input, text) => { input.value = text; input.dispatchEvent(new InputEvent('input', {bubbles:true})); };
    const action = name => window.NodevisionState.activeActionHandler(name);
    const outside = (file, content) => fetch('/api/save', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({path:file, content, encoding:'utf8'})});
    {
      const file = 'graph.json', {host, session, source} = await open(file);
      check(!!source && JSON.parse(source.value).name === 'original', 'JSON opens registered editor');
      action('jsonToggleSource'); edit(source, '{"name":"toolbar"}');
      check(session.isDirty() && window.NodevisionState.fileIsDirty, 'JSON raw source publishes dirty state');
      document.querySelector('#global-toolbar [data-heading="File"] > button').click();
      document.querySelector('#global-toolbar [data-heading="Save File"] > button').click();
      await wait(async () => !session.isDirty() && JSON.parse(await disk(file)).name === 'toolbar', 'JSON toolbar save');
      check(JSON.parse(source.value).name === 'toolbar', 'JSON toolbar saves unapplied source');
      edit(source, '{"name":"shortcut"}'); let operation, calls = 0; const previousSave = window.saveCurrentFile;
      window.saveCurrentFile = (...args) => { calls++; return operation = previousSave(...args); };
      try { source.dispatchEvent(new KeyboardEvent('keydown', {key:'s', ctrlKey:true, bubbles:true, cancelable:true})); await wait(() => operation, 'JSON shortcut dispatch'); await operation; }
      finally { window.saveCurrentFile = previousSave; }
      check(calls === 1 && JSON.parse(await disk(file)).name === 'shortcut', 'JSON shortcut saves actual content');
      const alert = window.alert; window.alert = () => {};
      try { edit(source, '{invalid'); check(await window.saveCurrentFile() === false && session.isDirty() && source.value === '{invalid' && JSON.parse(await disk(file)).name === 'shortcut', 'JSON invalid source survives rejected save'); }
      finally { window.alert = alert; }
      window.alert = () => {};
      try { edit(source, ''); check(await window.saveCurrentFile() === false && session.isDirty() && source.value === '' && JSON.parse(await disk(file)).name === 'shortcut', 'JSON empty source cannot silently replace document'); }
      finally { window.alert = alert; }
      edit(source, '{"name":"local"}'); const oldFetch = window.fetch; window.alert = () => {};
      window.fetch = (url, options) => String(url) === '/api/save' ? Promise.resolve(new Response('{}', {status:503})) : oldFetch(url, options);
      try { check(await window.saveCurrentFile() === false && session.isDirty() && JSON.parse(await disk(file)).name === 'shortcut', 'JSON failed save preserves edits'); }
      finally { window.fetch = oldFetch; window.alert = alert; }
      let release; window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => {release = () => resolve(oldFetch(url, options));}) : oldFetch(url, options);
      try { const pending = window.saveCurrentFile(); await wait(() => release, 'JSON held save'); edit(source, '{later-invalid'); release(); await pending; }
      finally { window.fetch = oldFetch; }
      check(session.isDirty() && source.value === '{later-invalid' && JSON.parse(await disk(file)).name === 'local', 'JSON later invalid source survives in-flight save');
      window.alert = () => {};
      try { check(await window.saveCurrentFile() === false && session.isDirty(), 'JSON later invalid source cannot overwrite saved snapshot'); }
      finally { window.alert = alert; }
      edit(source, '{"name":"later"}'); check(await window.saveCurrentFile() && JSON.parse(await disk(file)).name === 'later', 'JSON corrected later source saves');
      edit(source, '{"name":"conflict"}'); check((await outside(file, '{"name":"external"}')).ok, 'JSON external writer commits');
      const confirm = window.confirm, prompt = window.prompt; window.confirm = () => false; window.alert = () => {};
      try {
        check(await window.saveCurrentFile() === false && session.isDirty() && JSON.parse(await disk(file)).name === 'external' && source.value.includes('conflict'), 'JSON conflict retains both versions');
        window.confirm = () => true; window.prompt = () => 'copy-' + file; await window.saveCurrentFile();
        check(JSON.parse(await disk('copy-' + file)).name === 'conflict' && JSON.parse(await disk(file)).name === 'external' && session.isDirty(), 'JSON conflict copy preserves both versions');
      } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; }
      const save = window.saveMDFile; host.__nvActiveEditorCleanup(); check(await save() === false, 'disposed JSON owner cannot save');
    }
    {
      const file = 'graph.json', {session} = await open(file);
      action('jsonAddProperty'); check(session.isDirty(), 'JSON graph mutation publishes dirty state');
      check(await window.saveCurrentFile() && Object.hasOwn(JSON.parse(await disk(file)), 'newProperty'), 'JSON graph mutation saves');
      window.NodevisionMetadataTools.applyMetadata({title:'Test metadata'});
      check(session.isDirty() && await window.saveCurrentFile() && JSON.parse(await disk(file)).metadata.title === 'Test metadata', 'JSON metadata mutation saves');
    }
    {
      const file = 'same-graph.json', {cell} = await open(file);
      const first = cell.__nvPanelTabs.tabs.find(tab => tab.contentElement.querySelector('[data-json-source]'));
      const firstSource = first.contentElement.querySelector('[data-json-source]'); action('jsonToggleSource'); edit(firstSource, '{"name":"first"}');
      const firstSave = window.saveMDFile, firstAction = window.NodevisionState.activeActionHandler, firstMetadata = window.NodevisionMetadataTools;
      const second = await window.__nvOpenPanelTab(cell, 'GraphicalEditor', 'EditorPanel', {filePath:file, allowDuplicateTab:true});
      const secondHost = await wait(() => second.contentElement.querySelector('[data-nv-graphical-editor-root="true"]'), 'second JSON host');
      await wait(() => secondHost.__nvFamilyTextContext, 'second JSON session');
      const secondSource = secondHost.querySelector('[data-json-source]'); action('jsonToggleSource'); edit(secondSource, '{"name":"second"}');
      let rejected = false; try { firstMetadata.applyMetadata({title:'wrong owner'}); } catch { rejected = true; }
      check(await firstSave() === false && firstAction('jsonAddProperty') === false && rejected && JSON.parse(await disk(file)).name === 'shared', 'inactive JSON owner cannot save or mutate');
      check(await window.saveCurrentFile() && JSON.parse(await disk(file)).name === 'second', 'active JSON owner saves its document');
      tabs.activatePanelTab(cell, first.tabId); const confirm = window.confirm, alert = window.alert; window.confirm = () => false; window.alert = () => {};
      try { check(await window.saveCurrentFile() === false && firstSource.value.includes('first') && window.NodevisionState.fileIsDirty, 'stale JSON owner retains edits'); }
      finally { window.confirm = confirm; window.alert = alert; }
      tabs.activatePanelTab(cell, second.tabId);
      check(tabs.closePanelTab(cell, first.tabId, {force:true}) && await firstSave() === false && typeof window.saveMDFile === 'function', 'closing inactive JSON owner preserves active save hook');
    }
    {
      const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', {panelClass:'EditorPanel', filePath:'malformed.json'});
      const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), 'malformed JSON host');
      await wait(() => host.textContent.includes('Load failed'), 'malformed JSON error');
      check(!host.__nvFamilyTextContext && await disk('malformed.json') === '{broken', 'malformed JSON cannot replace original');
    }
    return {checks};
  } catch (error) { throw Error(`After ${checks.length} checks (last: ${checks.at(-1) || 'none'}): ${error?.stack || error}`); }
})()

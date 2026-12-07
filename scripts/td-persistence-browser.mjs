// Nodevision/scripts/td-persistence-browser.mjs
// Exercise Thing Description sessions with the authenticated production persistence worker.
(async () => {
  const checks = [], pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (condition, message) => { if (!condition) throw Error(message); checks.push(message); console.info('R1_FAMILY_CHECK', message); };
  const wait = async (fn, message) => { for (let i = 0; i < 400; i++) { const result = await fn(); if (result) return result; await pause(25); } throw Error('Timeout: ' + message); };
  try {
    const login = document.querySelector('#login-form'); login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
    await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
    const workspace = await import('/panels/workspace.mjs'), tabs = await import('/panels/panelTabs.mjs');
    const disk = async file => fetch('/Notebook/' + file + '?' + Math.random(), { cache:'no-store' }).then(response => response.text());
    const open = async file => {
      const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:file });
      const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), file + ' host');
      const session = await wait(() => host.__nvFamilyTextContext, file + ' session');
      return { cell, host, session, title:host.querySelector('[data-meta="title"]') };
    };
    const edit = (input, value) => { input.value = value; input.dispatchEvent(new InputEvent('input', { bubbles:true })); };
    {
      const file = 'thing.td.json', { host, session, title } = await open(file);
      check(title.value === 'initial', 'Thing Description opens registered editor');
      edit(title, 'toolbar'); check(session.isDirty() && window.NodevisionState.fileIsDirty, 'Thing Description form publishes dirty state');
      document.querySelector('#global-toolbar [data-heading="File"] > button').click();
      const button = document.querySelector('#global-toolbar [data-heading="Save File"] > button'); button.click();
      await wait(async () => !session.isDirty() && JSON.parse(await disk(file)).title === 'toolbar', 'Thing Description toolbar save');
      check(true, 'Thing Description toolbar saves actual content');
      edit(title, 'shortcut'); let operation, calls = 0; const previousSave = window.saveCurrentFile;
      window.saveCurrentFile = (...args) => { calls++; return operation = previousSave(...args); };
      try { title.dispatchEvent(new KeyboardEvent('keydown', { key:'s', ctrlKey:true, bubbles:true, cancelable:true })); await wait(() => operation, 'Thing Description shortcut dispatch'); await operation; }
      finally { window.saveCurrentFile = previousSave; }
      check(calls === 1 && JSON.parse(await disk(file)).title === 'shortcut', 'Thing Description shortcut saves actual content');
      edit(title, 'local'); const oldFetch = window.fetch, alert = window.alert; window.alert = () => {};
      window.fetch = (url, options) => String(url) === '/api/save' ? Promise.resolve(new Response('{}', { status:503 })) : oldFetch(url, options);
      try { check(await window.saveCurrentFile() === false && session.isDirty() && JSON.parse(await disk(file)).title === 'shortcut', 'Thing Description failed save preserves edits'); }
      finally { window.fetch = oldFetch; window.alert = alert; }
      let release;
      window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => { release = () => resolve(oldFetch(url, options)); }) : oldFetch(url, options);
      try { const pending = window.saveCurrentFile(); await wait(() => release, 'Thing Description held save'); edit(title, 'later'); release(); await pending; }
      finally { window.fetch = oldFetch; }
      check(session.isDirty() && JSON.parse(await disk(file)).title === 'local', 'Thing Description later form edit stays dirty');
      check(await window.saveCurrentFile() && JSON.parse(await disk(file)).title === 'later', 'Thing Description later form edit saves');
      edit(title, 'pending-invalid'); const context = host.querySelector('[data-meta="context"]'), validContext = context.value;
      release = null; window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => { release = () => resolve(oldFetch(url, options)); }) : oldFetch(url, options);
      try { const pending = window.saveCurrentFile(); await wait(() => release, 'Thing Description save before invalid edit'); edit(context, '{'); release(); await pending; }
      finally { window.fetch = oldFetch; }
      check(session.isDirty() && JSON.parse(await disk(file)).title === 'pending-invalid', 'Thing Description invalid later form edit remains dirty after save');
      const invalidAlert = window.alert; window.alert = () => {};
      try { check(await window.saveCurrentFile() === false && session.isDirty(), 'Thing Description invalid form cannot overwrite saved content'); }
      finally { window.alert = invalidAlert; }
      edit(context, validContext); check(await window.saveCurrentFile(), 'Thing Description corrected form saves');
      edit(title, 'conflict');
      const outside = await fetch('/api/save', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ path:file, content:'{"title":"external"}', encoding:'utf8' }) });
      check(outside.ok, 'Thing Description external writer commits');
      const confirm = window.confirm, prompt = window.prompt, oldAlert = window.alert; window.confirm = () => false; window.alert = () => {};
      try {
        check(await window.saveCurrentFile() === false && session.isDirty() && JSON.parse(await disk(file)).title === 'external', 'Thing Description conflict retains both versions');
        window.confirm = () => true; window.prompt = () => 'copy-' + file; await window.saveCurrentFile();
        check(JSON.parse(await disk('copy-' + file)).title === 'conflict' && session.isDirty(), 'Thing Description conflict copy retains local edits');
      } finally { window.confirm = confirm; window.prompt = prompt; window.alert = oldAlert; }
      host.querySelector('[data-action="edit-json"]').click();
      const raw = host.querySelector('#markdown-editor'); edit(raw, '{invalid');
      host.querySelector('[data-action="view-json"]').click();
      check(raw.value === '{invalid' && raw.style.display !== 'none' && session.isDirty(), 'Thing Description invalid raw edits survive mode change');
      const oldConfirm = window.confirm; window.confirm = () => false;
      try { host.querySelector('[data-action="template"]').click(); check(raw.value === '{invalid' && raw.style.display !== 'none', 'Thing Description template refuses to discard dirty edits'); }
      finally { window.confirm = oldConfirm; }
      const save = window.saveMDFile; host.__nvActiveEditorCleanup(); check(await save() === false, 'Thing Description disposed owner cannot save');
    }
    {
      const file = 'same-thing.td.json', { cell } = await open(file);
      const first = cell.__nvPanelTabs.tabs.find(tab => tab.contentElement.querySelector('[data-meta="title"]'));
      const firstInput = first.contentElement.querySelector('[data-meta="title"]'); edit(firstInput, 'first');
      const firstSave = window.saveMDFile;
      const second = await window.__nvOpenPanelTab(cell, 'GraphicalEditor', 'EditorPanel', { filePath:file, allowDuplicateTab:true });
      const secondInput = await wait(() => second.contentElement.querySelector('[data-meta="title"]'), 'second Thing Description owner');
      await wait(() => second.contentElement.querySelector('[data-nv-graphical-editor-root="true"]')?.__nvFamilyTextContext, 'second Thing Description session');
      edit(secondInput, 'second');
      check(await firstSave() === false && JSON.parse(await disk(file)).title === 'shared', 'inactive Thing Description owner cannot save');
      check(await window.saveCurrentFile() && JSON.parse(await disk(file)).title === 'second', 'active Thing Description owner saves its own document');
      tabs.activatePanelTab(cell, first.tabId);
      const confirm = window.confirm, alert = window.alert; window.confirm = () => false; window.alert = () => {};
      try { check(await window.saveCurrentFile() === false && firstInput.value === 'first' && window.NodevisionState.fileIsDirty, 'stale Thing Description owner retains its edits'); }
      finally { window.confirm = confirm; window.alert = alert; }
      check(tabs.closePanelTab(cell, first.tabId, { force:true }) && await firstSave() === false, 'closed Thing Description owner cannot save');
    }
    {
      const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:'malformed.td.json' });
      const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), 'malformed Thing Description host');
      await wait(() => host.textContent.includes('Load failed'), 'malformed Thing Description error');
      check(!host.__nvFamilyTextContext && await disk('malformed.td.json') === '{broken', 'malformed Thing Description cannot replace original with template');
    }
    {
      const oldFetch = window.fetch;
      window.fetch = (url, options) => String(url).includes('/Notebook/load-error.td.json') ? Promise.resolve(new Response('unavailable', { status:503 })) : oldFetch(url, options);
      try {
        const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:'load-error.td.json' });
        const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), 'failed Thing Description host');
        await wait(() => host.textContent.includes('Load failed'), 'Thing Description load failure');
        check(!host.__nvFamilyTextContext && !window.saveMDFile, 'failed Thing Description read cannot install an unconditional save');
      } finally { window.fetch = oldFetch; }
    }
    {
      const file = 'new-thing.td.json', { session } = await open(file);
      check(await window.saveCurrentFile() && JSON.parse(await disk(file)).title && !session.isDirty(), 'new Thing Description uses absent-destination creation');
    }
    {
      const file = 'race-thing.td.json', { session, title } = await open(file); edit(title, 'local new');
      const outside = await fetch('/api/save', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ path:file, content:'{"title":"external"}', encoding:'utf8' }) });
      const confirm = window.confirm, alert = window.alert; window.confirm = () => false; window.alert = () => {};
      try { check(outside.ok && await window.saveCurrentFile() === false && JSON.parse(await disk(file)).title === 'external', 'new Thing Description rejects a destination created after open'); }
      finally { window.confirm = confirm; window.alert = alert; }
      check(session.isDirty() && title.value === 'local new', 'new Thing Description conflict retains local edits');
    }
    return { checks };
  } catch (error) { throw Error(`After ${checks.length} checks (last: ${checks.at(-1) || 'none'}): ${error?.stack || error}`); }
})()

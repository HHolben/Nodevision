// Exercise the registered PHP editor against the production persistence worker.
(async () => {
  const checks = [], pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (ok, name) => { if (!ok) throw Error(name); checks.push(name); console.info('R1_FAMILY_CHECK', name); };
  const wait = async (fn, name) => { for (let i = 0; i < 400; i++) { const value = await fn(); if (value) return value; await pause(25); } throw Error('Timeout: ' + name); };
  try {
    const login = document.querySelector('#login-form'); login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
    await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
    const workspace = await import('/panels/workspace.mjs'), tabs = await import('/panels/panelTabs.mjs');
    const disk = file => fetch('/Notebook/' + file + '?' + Math.random(), {cache:'no-store'}).then(response => response.text());
    const open = async file => {
      const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', {panelClass:'EditorPanel', filePath:file});
      const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), file + ' host');
      const session = await wait(() => host.__nvFamilyTextContext, file + ' session');
      return {cell, host, session, input:host.querySelector('.nv-php-input')};
    };
    const edit = (input, text) => { input.value = text; input.dispatchEvent(new InputEvent('input', {bubbles:true})); };
    const outside = (file, content) => fetch('/api/save', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({path:file, content, encoding:'utf8'})});
    {
      const file = 'probe.php', {host, session, input} = await open(file);
      check(input.value.includes('original'), 'PHP registered editor loads original');
      edit(input, '<?php echo "toolbar"; ?>\n');
      check(session.isDirty() && window.NodevisionState.fileIsDirty, 'PHP input publishes dirty state');
      document.querySelector('#global-toolbar [data-heading="File"] > button').click();
      document.querySelector('#global-toolbar [data-heading="Save File"] > button').click();
      await wait(async () => !session.isDirty() && (await disk(file)).includes('toolbar'), 'PHP toolbar save');
      check(true, 'PHP toolbar persists source');
      edit(input, '<?php echo "shortcut"; ?>\n'); let operation, calls = 0; const previous = window.saveCurrentFile;
      window.saveCurrentFile = (...args) => { calls++; return operation = previous(...args); };
      try { input.dispatchEvent(new KeyboardEvent('keydown', {key:'s',ctrlKey:true,bubbles:true,cancelable:true})); await wait(() => operation, 'PHP shortcut'); await operation; }
      finally { window.saveCurrentFile = previous; }
      check(calls === 1 && (await disk(file)).includes('shortcut'), 'PHP synthetic shortcut persists source');
      check(window.setEditorMarkdown('<?php echo "command"; ?>\n') && session.isDirty() && input.value.includes('command'), 'PHP source setter updates the owning editor');
      window.dispatchEvent(new CustomEvent('nv-php-editor-command', {detail:{command:'save'}}));
      await wait(async () => !session.isDirty() && (await disk(file)).includes('command'), 'PHP editor command save');
      check(true, 'PHP editor command persists source');
      edit(input, '<?php echo "local"; ?>\n'); const oldFetch = window.fetch, alert = window.alert; window.alert = () => {};
      window.fetch = (url, options) => String(url) === '/api/save' ? Promise.resolve(new Response('{}', {status:503})) : oldFetch(url, options);
      try { check(await window.saveCurrentFile() === false && session.isDirty() && (await disk(file)).includes('command'), 'PHP failed save retains edits'); }
      finally { window.fetch = oldFetch; window.alert = alert; }
      let release; window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => {release = () => resolve(oldFetch(url, options));}) : oldFetch(url, options);
      try { const pending = window.saveCurrentFile(); await wait(() => release, 'PHP held save'); edit(input, '<?php echo "later"; ?>\n'); release(); await pending; }
      finally { window.fetch = oldFetch; }
      check(session.isDirty() && input.value.includes('later') && (await disk(file)).includes('local'), 'PHP later edit survives pending save');
      check(await window.saveCurrentFile() && (await disk(file)).includes('later'), 'PHP later edit persists');
      edit(input, '<?php echo "save as"; ?>\n');
      await session.save('new-copy.php');
      check((await disk('new-copy.php')).includes('save as') && session.isDirty() && (await disk(file)).includes('later'), 'PHP Save As creates copy and retains owner changes');
      const collisionConfirm = window.confirm, collisionAlert = window.alert; window.confirm = () => false; window.alert = () => {};
      let existing;
      try { existing = await session.save('same.php'); }
      catch { existing = false; }
      finally { window.confirm = collisionConfirm; window.alert = collisionAlert; }
      check(existing === false && (await disk('same.php')).includes('shared'), 'PHP Save As refuses existing destination');
      check((await outside(file, '<?php echo "external"; ?>\n')).ok, 'PHP external replacement commits');
      const confirm = window.confirm, prompt = window.prompt; window.confirm = () => false; window.alert = () => {};
      try {
        check(await window.saveCurrentFile() === false && session.isDirty() && (await disk(file)).includes('external') && input.value.includes('save as'), 'PHP conflict retains both versions');
        window.confirm = () => true; window.prompt = () => 'conflict-copy.php'; await window.saveCurrentFile();
        check((await disk('conflict-copy.php')).includes('save as') && (await disk(file)).includes('external') && session.isDirty(), 'PHP conflict copy preserves both versions');
      } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; }
      const save = window.saveMDFile; host.__nvActiveEditorCleanup(); check(await save() === false, 'disposed PHP owner cannot save');
      const reopened = await open(file); check(reopened.input.value.includes('external'), 'PHP reopen reads persisted source');
    }
    {
      const file = 'same.php', {cell} = await open(file);
      const first = cell.__nvPanelTabs.tabs.find(tab => tab.contentElement.querySelector('.nv-php-input'));
      const firstInput = first.contentElement.querySelector('.nv-php-input'); edit(firstInput, '<?php echo "first"; ?>\n'); const firstSave = window.saveMDFile;
      const second = await window.__nvOpenPanelTab(cell, 'GraphicalEditor', 'EditorPanel', {filePath:file, allowDuplicateTab:true});
      const host = await wait(() => second.contentElement.querySelector('[data-nv-graphical-editor-root="true"]'), 'second PHP host');
      await wait(() => host.__nvFamilyTextContext, 'second PHP session');
      edit(host.querySelector('.nv-php-input'), '<?php echo "second"; ?>\n');
      check(await firstSave() === false && (await disk(file)).includes('shared'), 'inactive PHP owner cannot save');
      check(await window.saveCurrentFile() && (await disk(file)).includes('second'), 'active PHP owner saves');
      tabs.activatePanelTab(cell, first.tabId); const confirm = window.confirm, alert = window.alert; window.confirm = () => false; window.alert = () => {};
      try { check(await window.saveCurrentFile() === false && firstInput.value.includes('first') && window.NodevisionState.fileIsDirty, 'stale PHP owner retains changes'); }
      finally { window.confirm = confirm; window.alert = alert; }
      tabs.activatePanelTab(cell, second.tabId);
      check(tabs.closePanelTab(cell, first.tabId, {force:true}) && await firstSave() === false && typeof window.saveMDFile === 'function', 'closing inactive PHP owner preserves active hook');
    }
    return {checks};
  } catch (error) { throw Error(`After ${checks.length} checks (last: ${checks.at(-1) || 'none'}): ${error?.stack || error}`); }
})()

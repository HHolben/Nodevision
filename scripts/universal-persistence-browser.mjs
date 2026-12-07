// Exercise direct universal-editor saves against the production persistence worker.
(async () => {
  const checks = [], pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (ok, name) => { if (!ok) throw Error(name); checks.push(name); console.info('R1_FAMILY_CHECK', name); };
  const wait = async (fn, name) => { for (let i = 0; i < 400; i++) { const x = await fn(); if (x) return x; await pause(25); } throw Error('Timeout: ' + name); };
  try {
    const login = document.querySelector('#login-form'); login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
    await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
    const workspace = await import('/panels/workspace.mjs'), tabs = await import('/panels/panelTabs.mjs');
    const editor = await import('/PanelInstances/EditorPanels/GraphicalEditors/UniversalFileEditor.mjs');
    const disk = file => fetch('/Notebook/' + file + '?' + Math.random(), {cache:'no-store'}).then(r => r.text());
    const bytes = file => fetch('/Notebook/' + file + '?' + Math.random(), {cache:'no-store'}).then(r => r.arrayBuffer()).then(x => Array.from(new Uint8Array(x)));
    const open = async file => {
      const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', {panelClass:'EditorPanel',filePath:file});
      const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), file + ' host');
      await wait(() => host.__nvFamilyTextContext || host.__nvFamilyBinaryContext, file + ' initial editor');
      host.__nvActiveEditorCleanup?.(); host.__nvFamilyTextContext?.destroy(); host.__nvFamilyBinaryContext?.destroy();
      const session = await editor.renderEditor(file, host); return {cell, host, session};
    };
    const edit = (input, value) => { input.value = value; input.dispatchEvent(new InputEvent('input',{bubbles:true})); };
    const outside = (file, content, encoding='utf8') => fetch('/api/save', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({path:file,content,encoding})});
    {
      const file = 'universal.txt', {host, session} = await open(file), input = host.querySelector('textarea');
      check(input.value === 'original', 'universal text direct module opens original');
      edit(input, 'toolbar'); check(session.isDirty() && window.NodevisionState.fileIsDirty, 'universal text publishes dirty state');
      document.querySelector('#global-toolbar [data-heading="File"] > button').click(); document.querySelector('#global-toolbar [data-heading="Save File"] > button').click();
      await wait(async () => !session.isDirty() && await disk(file) === 'toolbar', 'universal text toolbar save');
      check(true, 'universal text toolbar persists content');
      edit(input, 'shortcut'); let operation, calls = 0; const previous = window.saveCurrentFile;
      window.saveCurrentFile = (...args) => { calls++; return operation = previous(...args); };
      try { input.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true})); await wait(() => operation, 'universal shortcut'); await operation; }
      finally { window.saveCurrentFile = previous; }
      check(calls === 1 && await disk(file) === 'shortcut', 'universal text shortcut persists content');
      edit(input, 'local'); const oldFetch = window.fetch, alert = window.alert; window.alert = () => {};
      window.fetch = (url, options) => String(url) === '/api/save' ? Promise.resolve(new Response('{}',{status:503})) : oldFetch(url, options);
      try { check(await window.saveCurrentFile() === false && session.isDirty() && await disk(file) === 'shortcut', 'universal text failed save preserves edits'); }
      finally { window.fetch = oldFetch; window.alert = alert; }
      let release; window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => {release = () => resolve(oldFetch(url, options));}) : oldFetch(url, options);
      try { const pending = window.saveCurrentFile(); await wait(() => release, 'universal text held save'); edit(input, 'later'); release(); await pending; }
      finally { window.fetch = oldFetch; }
      check(session.isDirty() && input.value === 'later' && await disk(file) === 'local', 'universal text later edit stays dirty');
      check(await window.saveCurrentFile() && await disk(file) === 'later', 'universal text later edit saves');
      edit(input, 'conflict');
      await session.save('save-as-universal.txt');
      check(await disk('save-as-universal.txt') === 'conflict' && await disk(file) === 'later' && session.isDirty(), 'text Save As creates copy and retains original owner');
      const existingText = await disk('probe.txt'), confirmExisting = window.confirm; window.confirm = () => false;
      try { await session.save('probe.txt').catch(() => false); check(await disk('probe.txt') === existingText && session.isDirty(), 'text Save As refuses an existing destination'); }
      finally { window.confirm = confirmExisting; }
      check((await outside(file, 'external')).ok, 'universal text external writer commits');
      const confirm = window.confirm, prompt = window.prompt; window.confirm = () => false; window.alert = () => {};
      try {
        check(await window.saveCurrentFile() === false && session.isDirty() && await disk(file) === 'external', 'universal text conflict retains both versions');
        window.confirm = () => true; window.prompt = () => 'copy-' + file; await window.saveCurrentFile();
        check(await disk('copy-' + file) === 'conflict' && await disk(file) === 'external' && session.isDirty(), 'universal text conflict copy preserves both versions');
      } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; }
      const save = window.saveMDFile; host.__nvActiveEditorCleanup(); check(await save() === false, 'disposed universal text owner cannot save');
    }
    {
      const file = 'universal.bin', {host, session} = await open(file), picker = host.querySelector('input[type="file"]');
      const select = async (data, name) => { const transfer = new DataTransfer(); transfer.items.add(new File([new Uint8Array(data)],name)); picker.files = transfer.files; picker.dispatchEvent(new Event('change',{bubbles:true})); await wait(() => host.textContent.includes(name), name + ' selected'); };
      check(JSON.stringify(await bytes(file)) === '[0,1,2]', 'universal binary direct module opens bytes');
      await select([4,5], 'toolbar.bin'); check(session.isDirty() && window.NodevisionState.fileIsDirty, 'universal binary selection publishes dirty state');
      document.querySelector('#global-toolbar [data-heading="File"] > button').click(); document.querySelector('#global-toolbar [data-heading="Save File"] > button').click();
      await wait(async () => !session.isDirty() && JSON.stringify(await bytes(file)) === '[4,5]', 'universal binary toolbar save');
      check(true, 'universal binary toolbar persists bytes');
      await select([3], 'shortcut.bin'); let operation, calls = 0; const previous = window.saveCurrentFile;
      window.saveCurrentFile = (...args) => { calls++; return operation = previous(...args); };
      try { picker.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true})); await wait(() => operation, 'universal binary shortcut'); await operation; }
      finally { window.saveCurrentFile = previous; }
      check(calls === 1 && JSON.stringify(await bytes(file)) === '[3]', 'universal binary shortcut persists bytes');
      await select([4,5], 'replacement.bin');
      const oldFetch = window.fetch, alert = window.alert; window.alert = () => {};
      window.fetch = (url, options) => String(url) === '/api/save' ? Promise.resolve(new Response('{}',{status:503})) : oldFetch(url, options);
      try { check(await window.saveCurrentFile() === false && session.isDirty() && JSON.stringify(await bytes(file)) === '[3]', 'universal binary failed save retains selection'); }
      finally { window.fetch = oldFetch; window.alert = alert; }
      let release; window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => {release = () => resolve(oldFetch(url, options));}) : oldFetch(url, options);
      try { const pending = window.saveCurrentFile(); await wait(() => release, 'universal binary held save'); await select([6,7], 'later.bin'); release(); await pending; }
      finally { window.fetch = oldFetch; }
      check(session.isDirty() && JSON.stringify(await bytes(file)) === '[4,5]', 'universal binary later selection stays dirty');
      check(await window.saveCurrentFile() && JSON.stringify(await bytes(file)) === '[6,7]', 'universal binary later selection saves');
      await select([], 'empty.bin'); check(await window.saveCurrentFile() && (await bytes(file)).length === 0, 'universal binary empty replacement saves');
      await select([8], 'conflict.bin');
      await session.save('save-as-universal.bin');
      check(JSON.stringify(await bytes('save-as-universal.bin')) === '[8]' && (await bytes(file)).length === 0 && session.isDirty(), 'binary Save As creates copy and retains original owner');
      const existingBinary = JSON.stringify(await bytes('probe.bin')), confirmExisting = window.confirm; window.confirm = () => false;
      try { await session.save('probe.bin').catch(() => false); check(JSON.stringify(await bytes('probe.bin')) === existingBinary && session.isDirty(), 'binary Save As refuses an existing destination'); }
      finally { window.confirm = confirmExisting; }
      check((await outside(file, 'CQ==', 'base64')).ok, 'universal binary external writer commits');
      const confirm = window.confirm, prompt = window.prompt; window.confirm = () => false; window.alert = () => {};
      try {
        check(await window.saveCurrentFile() === false && session.isDirty() && JSON.stringify(await bytes(file)) === '[9]', 'universal binary conflict retains both versions');
        window.confirm = () => true; window.prompt = () => 'copy-' + file; await window.saveCurrentFile();
        check(JSON.stringify(await bytes('copy-' + file)) === '[8]' && JSON.stringify(await bytes(file)) === '[9]' && session.isDirty(), 'universal binary conflict copy preserves both versions');
      } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; }
      const save = window.saveWYSIWYGFile; host.__nvActiveEditorCleanup(); check(await save() === false, 'disposed universal binary owner cannot save');
    }
    {
      const file = 'same-universal.txt', {cell, host} = await open(file);
      const first = cell.__nvPanelTabs.tabs.find(tab => tab.contentElement.contains(host)), input = host.querySelector('textarea');
      edit(input, 'first'); const firstSave = window.saveMDFile;
      const second = await window.__nvOpenPanelTab(cell, 'GraphicalEditor', 'EditorPanel', {filePath:file, allowDuplicateTab:true});
      const secondHost = await wait(() => second.contentElement.querySelector('[data-nv-graphical-editor-root="true"]'), 'second universal host');
      await wait(() => secondHost.__nvFamilyTextContext, 'second initial owner'); secondHost.__nvActiveEditorCleanup?.(); secondHost.__nvFamilyTextContext?.destroy();
      const secondSession = await editor.renderEditor(file, secondHost), secondInput = secondHost.querySelector('textarea'); edit(secondInput, 'second');
      check(await firstSave() === false && await disk(file) === 'shared', 'inactive universal owner cannot save');
      check(await window.saveCurrentFile() && await disk(file) === 'second' && !secondSession.isDirty(), 'active universal owner saves its document');
      tabs.activatePanelTab(cell, first.tabId); const confirm = window.confirm, alert = window.alert; window.confirm = () => false; window.alert = () => {};
      try { check(await window.saveCurrentFile() === false && input.value === 'first' && window.NodevisionState.fileIsDirty, 'stale universal owner retains edits'); }
      finally { window.confirm = confirm; window.alert = alert; }
      tabs.activatePanelTab(cell, second.tabId);
      check(tabs.closePanelTab(cell, first.tabId, {force:true}) && await firstSave() === false && typeof window.saveMDFile === 'function', 'closing inactive universal owner preserves active save hook');
    }
    {
      const file = 'same-universal.bin', {cell, host} = await open(file);
      const first = cell.__nvPanelTabs.tabs.find(tab => tab.contentElement.contains(host)), picker = host.querySelector('input[type="file"]');
      const select = async (input, scope, data, name) => { const transfer = new DataTransfer(); transfer.items.add(new File([new Uint8Array(data)],name)); input.files = transfer.files; input.dispatchEvent(new Event('change',{bubbles:true})); await wait(() => scope.textContent.includes(name), name + ' selected'); };
      await select(picker, host, [1,1], 'first-binary.bin'); const firstSave = window.saveWYSIWYGFile;
      const second = await window.__nvOpenPanelTab(cell, 'GraphicalEditor', 'EditorPanel', {filePath:file, allowDuplicateTab:true});
      const secondHost = await wait(() => second.contentElement.querySelector('[data-nv-graphical-editor-root="true"]'), 'second universal binary host');
      await wait(() => secondHost.__nvFamilyBinaryContext, 'second initial binary owner'); secondHost.__nvActiveEditorCleanup?.(); secondHost.__nvFamilyBinaryContext?.destroy();
      const secondSession = await editor.renderEditor(file, secondHost), secondPicker = secondHost.querySelector('input[type="file"]');
      await select(secondPicker, secondHost, [2,2], 'second-binary.bin');
      check(await firstSave() === false && JSON.stringify(await bytes(file)) === '[0,1,2]', 'inactive universal binary owner cannot save');
      check(await window.saveCurrentFile() && JSON.stringify(await bytes(file)) === '[2,2]' && !secondSession.isDirty(), 'active universal binary owner saves its selection');
      tabs.activatePanelTab(cell, first.tabId); const confirm = window.confirm, alert = window.alert; window.confirm = () => false; window.alert = () => {};
      try { check(await window.saveCurrentFile() === false && host.textContent.includes('first-binary.bin') && window.NodevisionState.fileIsDirty, 'stale universal binary owner retains its selection'); }
      finally { window.confirm = confirm; window.alert = alert; }
      tabs.activatePanelTab(cell, second.tabId);
      check(tabs.closePanelTab(cell, first.tabId, {force:true}) && await firstSave() === false && typeof window.saveWYSIWYGFile === 'function', 'closing inactive universal binary owner preserves active save hook');
    }
    return {checks};
  } catch (error) { throw Error(`After ${checks.length} checks (last: ${checks.at(-1) || 'none'}): ${error?.stack || error}`); }
})()

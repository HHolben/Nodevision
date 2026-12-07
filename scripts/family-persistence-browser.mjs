// Nodevision/scripts/family-persistence-browser.mjs
// Verify representative text and XML family edits in the authenticated production workspace.
(async () => {
  const checks = [], pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (condition, message) => { if (!condition) throw Error(message); checks.push(message); console.info('R1_FAMILY_CHECK', message); };
  const wait = async (predicate, message) => { for (let i = 0; i < 400; i++) { const value = await predicate(); if (value) return value; await pause(25); } throw Error('Timeout: ' + message); };
  try {
  const login = document.querySelector('#login-form'); login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
  const workspace = await import('/panels/workspace.mjs');
  const disk = async file => fetch('/Notebook/' + file + '?' + Math.random(), { cache:'no-store' }).then(response => response.text());
  {
    const file = 'bom.txt';
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:file });
    const input = await wait(() => cell.querySelector('#markdown-editor'), 'BOM text editor');
    await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]')?.__nvFamilyTextContext, 'BOM text session');
    input.value = 'C\nD'; input.dispatchEvent(new InputEvent('input', { bubbles:true }));
    check(await window.saveCurrentFile(), 'BOM text edit saves');
    const actual = Array.from(new Uint8Array(await fetch('/Notebook/' + file + '?' + Math.random(), { cache:'no-store' }).then(response => response.arrayBuffer())));
    check(JSON.stringify(actual) === '[239,187,191,67,13,10,68]', 'text edit retains UTF-8 BOM and CRLF');
    input.value = 'E\nF'; input.dispatchEvent(new InputEvent('input', { bubbles:true }));
    check(await window.saveCurrentFile(), 'BOM text edit can save again using its updated byte revision');
    input.value = 'G\nH'; input.dispatchEvent(new InputEvent('input', { bubbles:true }));
    const outside = await fetch('/api/save', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ path:file, content:'external', encoding:'utf8' }) });
    check(outside.ok, 'BOM text external writer commits');
    const confirm = window.confirm, prompt = window.prompt, alert = window.alert; window.confirm = () => false; window.alert = () => {};
    try {
      check(await window.saveCurrentFile() === false && await disk(file) === 'external' && window.NodevisionState.fileIsDirty, 'BOM text conflict preserves external and local versions');
      window.confirm = () => true; window.prompt = () => 'conflict-copy-' + file; await window.saveCurrentFile();
      const copy = Array.from(new Uint8Array(await fetch('/Notebook/conflict-copy-' + file + '?' + Math.random()).then(response => response.arrayBuffer())));
      check(JSON.stringify(copy) === '[239,187,191,71,13,10,72]' && await disk(file) === 'external', 'BOM text conflict copy preserves formatting and source');
    } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; }
  }
  {
    const file = 'invalid.txt';
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:file });
    const input = await wait(() => cell.querySelector('#markdown-editor'), 'invalid-encoding text editor');
    await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]')?.__nvFamilyTextContext, 'invalid-encoding text session');
    await wait(() => cell.textContent.includes('not valid UTF-8'), 'invalid UTF-8 warning');
    check(cell.textContent.includes('not valid UTF-8'), 'invalid UTF-8 is disclosed before editing');
    input.value = 'edited'; input.dispatchEvent(new InputEvent('input', { bubbles:true }));
    const alert = window.alert; window.alert = () => {};
    try {
      const saved = await window.saveCurrentFile();
      const actual = Array.from(new Uint8Array(await fetch('/Notebook/' + file + '?' + Math.random(), { cache:'no-store' }).then(response => response.arrayBuffer())));
      check(saved === false && window.NodevisionState.fileIsDirty && JSON.stringify(actual) === '[255,65]', 'invalid UTF-8 edit cannot silently replace original bytes');
    } finally { window.alert = alert; }
  }
  {
    const file = 'mixed.txt';
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:file });
    const input = await wait(() => cell.querySelector('#markdown-editor'), 'mixed-endings text editor');
    await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]')?.__nvFamilyTextContext, 'mixed-endings text session');
    input.value = 'edited'; input.dispatchEvent(new InputEvent('input', { bubbles:true }));
    const alert = window.alert; window.alert = () => {};
    try {
      const saved = await window.saveCurrentFile();
      const actual = Array.from(new Uint8Array(await fetch('/Notebook/' + file + '?' + Math.random(), { cache:'no-store' }).then(response => response.arrayBuffer())));
      check(saved === false && window.NodevisionState.fileIsDirty && JSON.stringify(actual) === '[65,13,10,66,10,67]', 'mixed line ending edit preserves original bytes');
    } finally { window.alert = alert; }
  }
  for (const fixture of [
    { file:'probe.txt', initial:'original text', toolbar:'text toolbar', shortcut:'text shortcut', recovery:'text recovery' },
    { file:'probe.xml', initial:'<root>original</root>', toolbar:'<root>toolbar</root>', shortcut:'<root>shortcut</root>', recovery:'<root>recovery</root>' }
  ]) {
    let cell, input;
    const open = async () => { cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:fixture.file }); input = await wait(() => cell.querySelector('#markdown-editor'), fixture.file + ' editor'); await wait(() => input.value.length > 0, fixture.file + ' content'); };
    const edit = value => { input.value = value; input.dispatchEvent(new InputEvent('input', { bubbles:true })); };
    await open(); check(input.value === fixture.initial, fixture.file + ' opens existing content');
    edit(fixture.toolbar); check(window.NodevisionState.fileIsDirty, fixture.file + ' publishes dirty state');
    document.querySelector('#global-toolbar [data-heading="File"] > button').click();
    const button = document.querySelector('#global-toolbar [data-heading="Save File"] > button'); check(button && !button.disabled, fixture.file + ' toolbar Save enabled'); button.click();
    await wait(async () => await disk(fixture.file) === fixture.toolbar, fixture.file + ' toolbar persistence');
    await open(); check(input.value === fixture.toolbar, fixture.file + ' reopens toolbar edit');
    edit(fixture.shortcut); let operation, calls = 0; const original = window.saveCurrentFile;
    window.saveCurrentFile = (...args) => { calls++; return operation = original(...args); };
    try { input.dispatchEvent(new KeyboardEvent('keydown', { key:'s', ctrlKey:true, bubbles:true, cancelable:true })); await wait(() => operation, fixture.file + ' shortcut dispatch'); await operation; }
    finally { window.saveCurrentFile = original; }
    check(calls === 1, fixture.file + ' shortcut dispatches once');
    await open(); check(input.value === fixture.shortcut, fixture.file + ' reopens shortcut edit');
    edit(fixture.recovery); const oldFetch = window.fetch;
    window.fetch = (url, options) => String(url) === '/api/save' ? Promise.resolve(new Response(JSON.stringify({ error:'injected failure' }), { status:503, headers:{'Content-Type':'application/json'} })) : oldFetch(url, options);
    let result; const oldAlert = window.alert; window.alert = () => {};
    try { result = await window.saveCurrentFile(); } finally { window.fetch = oldFetch; window.alert = oldAlert; }
    check(result === false && window.NodevisionState.fileIsDirty && await disk(fixture.file) === fixture.shortcut, fixture.file + ' failed save retains edit and bytes');
    check(await window.saveCurrentFile(), fixture.file + ' retries save');
    await open(); check(input.value === fixture.recovery, fixture.file + ' reopens recovered edit');
    const snapshot = fixture.file.endsWith('.xml') ? '<root>pending</root>' : 'text pending';
    const later = fixture.file.endsWith('.xml') ? '<root>later</root>' : 'text later';
    edit(snapshot); let release;
    window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => { release = () => resolve(oldFetch(url, options)); }) : oldFetch(url, options);
    try {
      const pending = window.saveCurrentFile(); await wait(() => release, fixture.file + ' delayed save');
      edit(later); release(); await pending;
    } finally { window.fetch = oldFetch; }
    check(window.NodevisionState.fileIsDirty && await disk(fixture.file) === snapshot, fixture.file + ' edit during save remains dirty');
    check(await window.saveCurrentFile(), fixture.file + ' saves later edit');
    await open(); check(input.value === later, fixture.file + ' reopens later edit');
    const uncertain = fixture.file.endsWith('.xml') ? '<root>uncertain</root>' : 'text uncertain';
    edit(uncertain); const savedAlert = window.alert, savedConfirm = window.confirm;
    window.alert = () => {}; window.confirm = () => false;
    window.fetch = async (url, options) => {
      const response = await oldFetch(url, options);
      if (String(url) === '/api/save') throw Error('injected lost response after commit');
      return response;
    };
    try {
      check(await window.saveCurrentFile() === false && await disk(fixture.file) === uncertain && window.NodevisionState.fileIsDirty, fixture.file + ' lost response preserves uncertain dirty state');
    } finally { window.fetch = oldFetch; }
    try {
      check(await window.saveCurrentFile() === false && await disk(fixture.file) === uncertain && window.NodevisionState.fileIsDirty, fixture.file + ' retry after uncertain commit detects conflict');
      let choices = [false, false, true]; window.confirm = () => choices.shift() ?? false;
      check(await window.saveCurrentFile() && !window.NodevisionState.fileIsDirty, fixture.file + ' explicitly resolves uncertain commit');
    } finally { window.alert = savedAlert; window.confirm = savedConfirm; }
    if (fixture.file.endsWith('.xml')) {
      edit('<root>'); const previousAlert = window.alert; window.alert = () => {};
      let invalid; try { invalid = await window.saveCurrentFile(); } finally { window.alert = previousAlert; }
      check(invalid === false && window.NodevisionState.fileIsDirty && await disk(fixture.file) === uncertain, 'invalid XML is rejected without changing saved bytes');
    }
    const local = fixture.file.endsWith('.xml') ? '<root>local</root>' : 'text local';
    const external = fixture.file.endsWith('.xml') ? '<root>external</root>' : 'text external';
    edit(local);
    const outside = await fetch('/api/save', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ path:fixture.file, content:external, encoding:'utf8' }) });
    check(outside.ok, fixture.file + ' external writer commits');
    const originalConfirm = window.confirm, originalPrompt = window.prompt, previousAlert = window.alert;
    window.confirm = () => false; window.alert = () => {};
    try {
      const conflict = await window.saveCurrentFile();
      check(conflict === false && await disk(fixture.file) === external && input.value === local && window.NodevisionState.fileIsDirty, fixture.file + ' rejects stale save without losing either version');
      window.confirm = () => true; window.prompt = () => 'conflict-copy-' + fixture.file;
      await window.saveCurrentFile();
      check(await disk('conflict-copy-' + fixture.file) === local && await disk(fixture.file) === external && input.value === local && window.NodevisionState.fileIsDirty, fixture.file + ' conflict copy preserves both versions');
    } finally { window.confirm = originalConfirm; window.prompt = originalPrompt; window.alert = previousAlert; }
    cell.remove(); check(!cell.isConnected, fixture.file + ' host detaches');
  }
  for (const fixture of [
    { file:'probe.pgn', toolbar:'[Event "toolbar"]', shortcut:'[Event "shortcut"]', local:'[Event "local"]', external:'[Event "external"]' },
    { file:'probe.geojson', toolbar:'{"type":"FeatureCollection","features":[],"name":"toolbar"}', shortcut:'{"type":"FeatureCollection","features":[],"name":"shortcut"}', local:'{"type":"FeatureCollection","features":[],"name":"local"}', external:'{"type":"FeatureCollection","features":[],"name":"external"}' },
  ]) {
    let cell, input;
    const open = async () => { cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:fixture.file }); input = await wait(() => cell.querySelector('#markdown-editor'), fixture.file + ' editor'); await wait(() => input.value.length > 0, fixture.file + ' initial content'); };
    const edit = value => { input.value = value; input.dispatchEvent(new InputEvent('input', { bubbles:true })); };
    await open(); check(input.value === await disk(fixture.file), fixture.file + ' opens current bytes');
    edit(fixture.toolbar); check(window.NodevisionState.fileIsDirty, fixture.file + ' publishes dirty state');
    document.querySelector('#global-toolbar [data-heading="File"] > button').click();
    const button = document.querySelector('#global-toolbar [data-heading="Save File"] > button'); check(button && !button.disabled, fixture.file + ' toolbar Save enabled'); button.click();
    await wait(async () => await disk(fixture.file) === fixture.toolbar, fixture.file + ' toolbar persistence');
    await open(); check(input.value === fixture.toolbar, fixture.file + ' reopens toolbar edit');
    edit(fixture.shortcut); let operation, calls = 0; const previousSave = window.saveCurrentFile;
    window.saveCurrentFile = (...args) => { calls++; return operation = previousSave(...args); };
    try { input.dispatchEvent(new KeyboardEvent('keydown', { key:'s', ctrlKey:true, bubbles:true, cancelable:true })); await wait(() => operation, fixture.file + ' shortcut'); await operation; }
    finally { window.saveCurrentFile = previousSave; }
    await open(); check(calls === 1 && input.value === fixture.shortcut, fixture.file + ' shortcut saves and reopens');
    edit(fixture.local);
    const outside = await fetch('/api/save', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ path:fixture.file, content:fixture.external, encoding:'utf8' }) });
    check(outside.ok, fixture.file + ' external writer commits');
    const confirm = window.confirm, prompt = window.prompt, alert = window.alert; window.confirm = () => false; window.alert = () => {};
    try {
      check(await window.saveCurrentFile() === false && await disk(fixture.file) === fixture.external && input.value === fixture.local && window.NodevisionState.fileIsDirty, fixture.file + ' stale save preserves both versions');
      window.confirm = () => true; window.prompt = () => 'conflict-copy-' + fixture.file;
      await window.saveCurrentFile();
      check(await disk('conflict-copy-' + fixture.file) === fixture.local && await disk(fixture.file) === fixture.external, fixture.file + ' saves a separate conflict copy');
    } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; }
  }
  {
    const file = 'replacement.pgn';
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:file });
    const input = await wait(() => cell.querySelector('#markdown-editor'), 'document replacement text');
    const picker = await wait(() => cell.querySelector('input[type="file"]'), 'document replacement picker');
    const transfer = new DataTransfer(); transfer.items.add(new File(['[Event "replacement"]'], 'replacement.pgn'));
    picker.files = transfer.files; picker.dispatchEvent(new Event('change', { bubbles:true }));
    await wait(() => cell.textContent.includes('Ready:'), 'document replacement selected');
    check(window.NodevisionState.fileIsDirty, 'text document replacement publishes dirty state');
    const outside = await fetch('/api/save', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ path:file, content:'[Event "external"]', encoding:'utf8' }) });
    check(outside.ok, 'text document replacement external writer commits');
    const confirm = window.confirm, prompt = window.prompt, alert = window.alert; window.confirm = () => false; window.alert = () => {};
    try {
      check(await window.saveCurrentFile() === false && await disk(file) === '[Event "external"]' && window.NodevisionState.fileIsDirty, 'text document replacement rejects stale save');
      window.confirm = () => true; window.prompt = () => 'conflict-copy-' + file;
      await window.saveCurrentFile();
      check(await disk('conflict-copy-' + file) === '[Event "replacement"]' && await disk(file) === '[Event "external"]' && window.NodevisionState.fileIsDirty, 'text document replacement conflict copy preserves both versions');
    } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; }
    const save = window.saveMDFile; cell.remove();
    check(await save() === false && await disk(file) === '[Event "external"]', 'detached document replacement cannot save');
  }
  {
    const file = 'replacement.pgn';
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:file });
    const input = await wait(() => cell.querySelector('#markdown-editor'), 'document replacement reopen');
    const picker = await wait(() => cell.querySelector('input[type="file"]'), 'document replacement reopen picker');
    const cancel = Array.from(cell.querySelectorAll('button')).find(button => button.textContent === 'Cancel replacement');
    const select = async (data, name) => { const transfer = new DataTransfer(); transfer.items.add(new File([new Uint8Array(data)], name)); picker.files = transfer.files; picker.dispatchEvent(new Event('change', { bubbles:true })); };
    const contents = async () => Array.from(new Uint8Array(await fetch('/Notebook/' + file + '?' + Math.random(), { cache:'no-store' }).then(response => response.arrayBuffer())));
    input.value = '[Event "unsaved"]'; input.dispatchEvent(new InputEvent('input', { bubbles:true }));
    const confirm = window.confirm; let prompted = false; window.confirm = () => { prompted = true; return false; };
    try { await select([65], 'declined.pgn'); await wait(() => prompted, 'replacement approval'); }
    finally { window.confirm = confirm; }
    check(input.value === '[Event "unsaved"]' && !input.readOnly && window.NodevisionState.fileIsDirty, 'declined replacement preserves unsaved text');
    window.confirm = () => true;
    try { await select([65], 'cancelled.pgn'); await wait(() => cell.textContent.includes('Ready: cancelled.pgn'), 'replacement for cancellation'); }
    finally { window.confirm = confirm; }
    check(input.readOnly && !cancel.hidden, 'replacement stages without overwriting the text buffer');
    cancel.click();
    check(!input.readOnly && input.value === '[Event "unsaved"]' && window.NodevisionState.fileIsDirty, 'cancelling replacement restores unsaved text');
    document.querySelector('#global-toolbar [data-heading="File"] > button').click();
    const button = document.querySelector('#global-toolbar [data-heading="Save File"] > button'); button.click();
    await wait(async () => !window.NodevisionState.fileIsDirty && await disk(file) === '[Event "unsaved"]', 'document text toolbar save after cancellation');
    await select([65,66,13,10], 'first.pgn'); await wait(() => cell.textContent.includes('Ready: first.pgn'), 'first byte replacement');
    const oldFetch = window.fetch, alert = window.alert; window.alert = () => {};
    window.fetch = (url, options) => String(url) === '/api/save' ? Promise.resolve(new Response(JSON.stringify({ error:'injected failure' }), { status:503, headers:{'Content-Type':'application/json'} })) : oldFetch(url, options);
    try { check(await window.saveCurrentFile() === false && window.NodevisionState.fileIsDirty && input.readOnly && await disk(file) === '[Event "unsaved"]', 'failed text document replacement preserves selection and disk'); }
    finally { window.fetch = oldFetch; window.alert = alert; }
    let release; window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => { release = () => resolve(oldFetch(url, options)); }) : oldFetch(url, options);
    window.confirm = () => true;
    try {
      const pending = window.saveCurrentFile(); await wait(() => release, 'held replacement save');
      await select([255,0,10], 'later.pgn'); await wait(() => cell.textContent.includes('Ready: later.pgn'), 'later replacement');
      release(); await pending;
    } finally { window.fetch = oldFetch; window.confirm = confirm; }
    check(window.NodevisionState.fileIsDirty && JSON.stringify(await contents()) === '[65,66,13,10]', 'later replacement stays dirty after pending save');
    let operation, calls = 0; const previousSave = window.saveCurrentFile;
    window.saveCurrentFile = (...args) => { calls++; return operation = previousSave(...args); };
    try { picker.dispatchEvent(new KeyboardEvent('keydown', { key:'s', ctrlKey:true, bubbles:true, cancelable:true })); await wait(() => operation, 'replacement shortcut'); await operation; }
    finally { window.saveCurrentFile = previousSave; }
    check(calls === 1 && JSON.stringify(await contents()) === '[255,0,10]' && !window.NodevisionState.fileIsDirty && !input.readOnly, 'replacement shortcut saves exact bytes and restores editing');
    check(cell.textContent.includes('not valid UTF-8'), 'non-UTF-8 replacement warns before editing');
    check(await window.saveCurrentFile() && JSON.stringify(await contents()) === '[255,0,10]', 'clean repeat save preserves non-UTF-8 replacement bytes');
    input.value = 'edited'; input.dispatchEvent(new InputEvent('input', { bubbles:true }));
    window.alert = () => {};
    try { check(await window.saveCurrentFile() === false && window.NodevisionState.fileIsDirty && JSON.stringify(await contents()) === '[255,0,10]', 'editing non-UTF-8 replacement preserves its original bytes'); }
    finally { window.alert = alert; }
    window.confirm = () => true;
    try { await select([], 'empty.pgn'); await wait(() => cell.textContent.includes('Ready: empty.pgn'), 'empty replacement'); }
    finally { window.confirm = confirm; }
    check(await window.saveCurrentFile() && (await contents()).length === 0, 'empty document replacement saves zero bytes');
    await select([88], 'pending.pgn'); await wait(() => cell.textContent.includes('Ready: pending.pgn'), 'replacement before cancelled selection');
    release = null; window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => { release = () => resolve(oldFetch(url, options)); }) : oldFetch(url, options);
    window.confirm = () => true;
    try {
      const pending = window.saveCurrentFile(); await wait(() => release, 'held save before cancel');
      await select([89], 'cancel-pending.pgn'); await wait(() => cell.textContent.includes('Ready: cancel-pending.pgn'), 'new pending selection');
      cancel.click(); release(); await pending;
    } finally { window.fetch = oldFetch; window.confirm = confirm; }
    check(window.NodevisionState.fileIsDirty && input.value === '' && JSON.stringify(await contents()) === '[88]', 'cancelling a newer selection during save keeps old text dirty');
    check(await window.saveCurrentFile() && (await contents()).length === 0, 'old text can be saved after pending selection cancellation');
  }
  {
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:'probe.bin' });
    const picker = await wait(() => cell.querySelector('input[type="file"]'), 'binary replacement picker');
    const contents = async path => Array.from(new Uint8Array(await fetch('/Notebook/' + path + '?' + Math.random(), { cache:'no-store' }).then(response => response.arrayBuffer())));
    check(JSON.stringify(await contents('probe.bin')) === '[1,2,3]', 'binary editor opens existing bytes');
    const selection = new DataTransfer(); selection.items.add(new File([new Uint8Array([4,5,6])], 'replacement.bin', { type:'application/octet-stream' }));
    picker.files = selection.files; picker.dispatchEvent(new Event('change', { bubbles:true }));
    await wait(() => cell.textContent.includes('Ready to replace'), 'binary upload read');
    check(window.NodevisionState.fileIsDirty, 'binary replacement publishes dirty state');
    const outside = await fetch('/api/save', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ path:'probe.bin', content:'CQgH', encoding:'base64' }) });
    check(outside.ok, 'binary external writer commits');
    const confirm = window.confirm, prompt = window.prompt, alert = window.alert; window.confirm = () => false; window.alert = () => {};
    try {
      check(await window.saveCurrentFile() === false && JSON.stringify(await contents('probe.bin')) === '[9,8,7]' && window.NodevisionState.fileIsDirty, 'binary stale replacement preserves external bytes');
      window.confirm = () => true; window.prompt = () => 'conflict-copy-probe.bin';
      await window.saveCurrentFile();
      check(JSON.stringify(await contents('conflict-copy-probe.bin')) === '[4,5,6]' && JSON.stringify(await contents('probe.bin')) === '[9,8,7]', 'binary conflict copy preserves both versions');
    } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; }
  }
  {
    let cell, picker;
    const contents = async () => Array.from(new Uint8Array(await fetch('/Notebook/save.bin?' + Math.random(), { cache:'no-store' }).then(response => response.arrayBuffer())));
    const open = async () => { cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:'save.bin' }); picker = await wait(() => cell.querySelector('input[type="file"]'), 'binary save picker'); };
    const select = async (values, name) => { const transfer = new DataTransfer(); transfer.items.add(new File([new Uint8Array(values)], name)); picker.files = transfer.files; picker.dispatchEvent(new Event('change', { bubbles:true })); await wait(() => cell.textContent.includes(name), 'binary replacement loaded'); };
    await open(); await select([4,5,6], 'toolbar.bin'); check(window.NodevisionState.fileIsDirty, 'binary upload publishes dirty state');
    document.querySelector('#global-toolbar [data-heading="File"] > button').click();
    const button = document.querySelector('#global-toolbar [data-heading="Save File"] > button'); check(button && !button.disabled, 'binary toolbar Save enabled'); button.click();
    await wait(async () => JSON.stringify(await contents()) === '[4,5,6]', 'binary toolbar persisted');
    await open(); check(JSON.stringify(await contents()) === '[4,5,6]', 'binary toolbar save reopens');
    await select([7,8,9], 'shortcut.bin'); let operation, calls = 0; const original = window.saveCurrentFile;
    window.saveCurrentFile = (...args) => { calls++; return operation = original(...args); };
    try { picker.dispatchEvent(new KeyboardEvent('keydown', { key:'s', ctrlKey:true, bubbles:true, cancelable:true })); await wait(() => operation, 'binary shortcut dispatch'); await operation; }
    finally { window.saveCurrentFile = original; }
    await open(); check(calls === 1 && JSON.stringify(await contents()) === '[7,8,9]', 'binary shortcut saves and reopens');
    await select([10,11,12], 'failure.bin'); const oldFetch = window.fetch, oldAlert = window.alert;
    window.alert = () => {}; window.fetch = (url, options) => String(url) === '/api/save' ? Promise.resolve(new Response(JSON.stringify({ error:'injected failure' }), { status:503, headers:{'Content-Type':'application/json'} })) : oldFetch(url, options);
    let failed; try { failed = await window.saveCurrentFile(); } finally { window.fetch = oldFetch; window.alert = oldAlert; }
    check(failed === false && window.NodevisionState.fileIsDirty && JSON.stringify(await contents()) === '[7,8,9]', 'binary failed save preserves selection and bytes');
    let release; window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => { release = () => resolve(oldFetch(url, options)); }) : oldFetch(url, options);
    try { const pending = window.saveCurrentFile(); await wait(() => release, 'binary held save'); await select([13,14], 'later.bin'); release(); await pending; }
    finally { window.fetch = oldFetch; }
    check(window.NodevisionState.fileIsDirty && JSON.stringify(await contents()) === '[10,11,12]', 'binary edit during save remains dirty');
    check(await window.saveCurrentFile() && JSON.stringify(await contents()) === '[13,14]', 'binary later selection saves');
    await open(); check(JSON.stringify(await contents()) === '[13,14]', 'binary later selection reopens');
    await select([], 'empty.bin');
    check(await window.saveCurrentFile() && (await contents()).length === 0, 'binary editor saves an empty replacement');
    check(await window.saveCurrentFile() && (await contents()).length === 0, 'binary editor can save the selected empty replacement again');
    await open(); check((await contents()).length === 0, 'empty binary replacement reopens');
  }
  for (const file of ['document.odt', 'geo.kmz']) {
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:file });
    const picker = await wait(() => cell.querySelector('input[type="file"]'), file + ' replacement picker');
    const read = async name => Array.from(new Uint8Array(await fetch('/Notebook/' + name + '?' + Math.random(), { cache:'no-store' }).then(response => response.arrayBuffer())));
    const selection = new DataTransfer(); selection.items.add(new File([new Uint8Array([4,5,6])], 'replacement.dat'));
    picker.files = selection.files; picker.dispatchEvent(new Event('change', { bubbles:true }));
    await wait(() => cell.textContent.includes('replacement.dat'), file + ' replacement loaded');
    check(window.NodevisionState.fileIsDirty, file + ' replacement publishes dirty state');
    const outside = await fetch('/api/save', { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ path:file, content:'CQgH', encoding:'base64' }) });
    check(outside.ok, file + ' external replacement commits');
    const confirm = window.confirm, prompt = window.prompt, alert = window.alert; window.confirm = () => false; window.alert = () => {};
    try {
      check(await window.saveCurrentFile() === false && JSON.stringify(await read(file)) === '[9,8,7]' && window.NodevisionState.fileIsDirty, file + ' stale replacement preserves external bytes');
      window.confirm = () => true; window.prompt = () => 'conflict-copy-' + file;
      await window.saveCurrentFile();
      check(JSON.stringify(await read('conflict-copy-' + file)) === '[4,5,6]' && JSON.stringify(await read(file)) === '[9,8,7]', file + ' conflict copy preserves both versions');
    } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; }
  }
  for (const fixture of [{ file:'media.bin', module:'MediaFamilyEditor' }, { file:'video.bin', module:'VideoFamilyEditor' }, { file:'usd-binary.bin', module:'USDeditor' }]) {
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:fixture.file });
    const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), fixture.file + ' host');
    await wait(() => host.__nvFamilyBinaryContext, fixture.file + ' initial editor');
    host.__nvFamilyBinaryContext.destroy();
    const editor = await import('/PanelInstances/EditorPanels/GraphicalEditors/' + fixture.module + '.mjs');
    const session = await editor.renderEditor(fixture.file, host);
    const picker = host.querySelector('input[type="file"]');
    const selection = new DataTransfer(); selection.items.add(new File([new Uint8Array([4,5,6])], 'replacement.dat'));
    picker.files = selection.files; picker.dispatchEvent(new Event('change', { bubbles:true }));
    await wait(() => host.textContent.includes('replacement.dat'), fixture.file + ' selection');
    check(session.isDirty() && window.NodevisionState.fileIsDirty, fixture.file + ' publishes replacement dirty state');
    const outside = await fetch('/api/save', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ path:fixture.file, content:'CQgH', encoding:'base64' }) });
    check(outside.ok, fixture.file + ' external writer commits');
    const read = async file => Array.from(new Uint8Array(await fetch('/Notebook/' + file + '?' + Math.random()).then(response => response.arrayBuffer())));
    const confirm = window.confirm, prompt = window.prompt, alert = window.alert; window.confirm = () => false; window.alert = () => {};
    try {
      check(await window.saveCurrentFile() === false && JSON.stringify(await read(fixture.file)) === '[9,8,7]' && session.isDirty(), fixture.file + ' rejects stale replacement');
      window.confirm = () => true; window.prompt = () => 'conflict-copy-' + fixture.file;
      await window.saveCurrentFile();
      check(JSON.stringify(await read('conflict-copy-' + fixture.file)) === '[4,5,6]' && session.isDirty(), fixture.file + ' copies local replacement');
    } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; }
    session.destroy(); check(await session.save() === false, fixture.file + ' disposed owner cannot save');
  }
  {
    const file = 'usd-text.bin';
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:file });
    const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), 'USD text host');
    await wait(() => host.__nvFamilyBinaryContext, 'USD initial editor');
    host.__nvFamilyBinaryContext.destroy();
    const editor = await import('/PanelInstances/EditorPanels/GraphicalEditors/USDeditor.mjs');
    const session = await editor.renderEditor(file, host), input = host.querySelector('#markdown-editor');
    const edit = value => { input.value = value; input.dispatchEvent(new InputEvent('input', { bubbles:true })); };
    edit('#usda 1.0\n# local\n');
    check(session.isDirty() && window.NodevisionState.fileIsDirty, 'USD text edit publishes dirty state');
    const oldFetch = window.fetch, oldAlert = window.alert; window.alert = () => {};
    window.fetch = (url, options) => String(url) === '/api/save' ? Promise.resolve(new Response('{}', { status:503 })) : oldFetch(url, options);
    try { check(await window.saveCurrentFile() === false && session.isDirty() && await disk(file) === '#usda 1.0\n', 'USD failed save preserves edit and disk'); }
    finally { window.fetch = oldFetch; window.alert = oldAlert; }
    let release;
    window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => { release = () => resolve(oldFetch(url, options)); }) : oldFetch(url, options);
    try {
      const pending = window.saveCurrentFile(); await wait(() => release, 'USD held save');
      edit('#usda 1.0\n# later\n'); release(); await pending;
    } finally { window.fetch = oldFetch; }
    check(session.isDirty() && await disk(file) === '#usda 1.0\n# local\n', 'USD later edit stays dirty during save');
    check(await window.saveCurrentFile() && await disk(file) === '#usda 1.0\n# later\n', 'USD later edit persists');
    edit('#usda 1.0\n# conflict\n');
    const outside = await fetch('/api/save', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ path:file, content:'external', encoding:'utf8' }) });
    check(outside.ok, 'USD text external writer commits');
    const confirm = window.confirm, prompt = window.prompt, alert = window.alert; window.confirm = () => false; window.alert = () => {};
    try {
      check(await window.saveCurrentFile() === false && await disk(file) === 'external' && session.isDirty(), 'USD text conflict retains local and external versions');
      window.confirm = () => true; window.prompt = () => 'conflict-copy-' + file; await window.saveCurrentFile();
      check(await disk('conflict-copy-' + file) === '#usda 1.0\n# conflict\n' && session.isDirty(), 'USD text conflict copy preserves local text');
    } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; }
    const save = window.saveMDFile; host.__nvActiveEditorCleanup();
    check(await save() === false, 'USD text disposed owner cannot save');
  }
  {
    const file = 'sound.bin';
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:file });
    const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), 'sound host');
    await wait(() => host.__nvFamilyBinaryContext, 'sound initial editor');
    host.__nvFamilyBinaryContext.destroy();
    const editor = await import('/PanelInstances/EditorPanels/GraphicalEditors/SoundFamilyEditor.mjs');
    const dispose = await editor.renderEditor(file, host), session = host.__nvFamilyBinaryContext;
    const picker = host.querySelector('input[type="file"]');
    const select = async (bytes, name) => {
      const transfer = new DataTransfer(); transfer.items.add(new File([new Uint8Array(bytes)], name, { type:'audio/webm' }));
      picker.files = transfer.files; picker.dispatchEvent(new Event('change', { bubbles:true }));
      await wait(() => host.textContent.includes(name), 'sound selection ' + name);
    };
    const read = async name => Array.from(new Uint8Array(await fetch('/Notebook/' + name + '?' + Math.random()).then(response => response.arrayBuffer())));
    await select([4,5,6], 'first.webm');
    check(session.isDirty() && window.NodevisionState.fileIsDirty, 'sound replacement publishes dirty state');
    let rejected = false;
    try { await session.save('sound-unsafe.wav'); } catch (error) { rejected = /validated WAV/.test(error.message); }
    check(rejected && session.isDirty() && !(await fetch('/Notebook/sound-unsafe.wav?' + Math.random())).ok, 'sound Save As rejects an incompatible WAV destination');
    const oldFetch = window.fetch, oldAlert = window.alert; window.alert = () => {};
    window.fetch = (url, options) => String(url) === '/api/save' ? Promise.resolve(new Response('{}', { status:503 })) : oldFetch(url, options);
    try { check(await window.saveCurrentFile() === false && session.isDirty() && JSON.stringify(await read(file)) === '[1,2,3]', 'sound failed save preserves replacement and disk'); }
    finally { window.fetch = oldFetch; window.alert = oldAlert; }
    let release;
    window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => { release = () => resolve(oldFetch(url, options)); }) : oldFetch(url, options);
    try {
      const pending = window.saveCurrentFile(); await wait(() => release, 'sound held save');
      await select([7,8], 'later.webm'); release(); await pending;
    } finally { window.fetch = oldFetch; }
    check(session.isDirty() && JSON.stringify(await read(file)) === '[4,5,6]', 'sound later selection remains dirty during save');
    check(await window.saveCurrentFile() && JSON.stringify(await read(file)) === '[7,8]', 'sound later selection persists');
    await select([], 'empty.webm');
    window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => { release = () => resolve(oldFetch(url, options)); }) : oldFetch(url, options);
    try {
      release = null;
      const pending = window.saveCurrentFile(); await wait(() => release, 'sound empty held save');
      Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Clear replacement').click();
      check(session.isDirty(), 'sound cleared selection remains dirty while its save is pending');
      release(); await pending;
    } finally { window.fetch = oldFetch; }
    check(!session.isDirty() && JSON.stringify(await read(file)) === '[]', 'sound empty save completes after clear');
    await select([10,11], 'conflict.webm');
    const outside = await fetch('/api/save', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ path:file, content:'CQgH', encoding:'base64' }) });
    check(outside.ok, 'sound external writer commits');
    const confirm = window.confirm, prompt = window.prompt, alert = window.alert; window.confirm = () => false; window.alert = () => {};
    try {
      check(await window.saveCurrentFile() === false && JSON.stringify(await read(file)) === '[9,8,7]' && session.isDirty(), 'sound conflict retains both replacements');
      window.confirm = () => true; window.prompt = () => 'conflict-copy-' + file; await window.saveCurrentFile();
      check(JSON.stringify(await read('conflict-copy-' + file)) === '[10,11]' && session.isDirty(), 'sound conflict copy preserves local bytes');
    } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; }
    Array.from(host.querySelectorAll('button')).find(button => button.textContent === 'Clear replacement').click();
    check(!session.isDirty(), 'sound clear removes pending replacement dirty state');
    const save = window.saveWYSIWYGFile; dispose(); check(await save() === false, 'disposed sound owner cannot save');
  }
  {
    const file = 'sound-record.bin';
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:file });
    const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), 'recording host');
    await wait(() => host.__nvFamilyBinaryContext, 'recording initial editor');
    host.__nvFamilyBinaryContext.destroy();
    const editor = await import('/PanelInstances/EditorPanels/GraphicalEditors/SoundFamilyEditor.mjs');
    const dispose = await editor.renderEditor(file, host), session = host.__nvFamilyBinaryContext;
    const devices = navigator.mediaDevices, getDescriptor = Object.getOwnPropertyDescriptor(devices, 'getUserMedia');
    const previousRecorder = window.MediaRecorder, confirm = window.confirm, prompt = window.prompt, alert = window.alert;
    let stopped = false;
    class FakeRecorder extends EventTarget {
      static isTypeSupported() { return true; }
      constructor() { super(); this.state = 'inactive'; this.mimeType = 'audio/webm'; }
      start() { this.state = 'recording'; }
      stop() { this.state = 'inactive'; const event = new Event('dataavailable'); Object.defineProperty(event, 'data', { value:new Blob([new Uint8Array([12,13])], { type:'audio/webm' }) }); this.dispatchEvent(event); this.dispatchEvent(new Event('stop')); }
    }
    Object.defineProperty(devices, 'getUserMedia', { configurable:true, value:async () => ({ getTracks:() => [{ stop:() => { stopped = true; } }] }) });
    window.MediaRecorder = FakeRecorder; window.confirm = () => false; window.alert = () => {};
    try {
      const button = Array.from(host.querySelectorAll('button')).find(item => item.textContent === 'Record');
      button.click(); await wait(() => button.textContent === 'Stop', 'simulated sound recording starts');
      const outside = await fetch('/api/save', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ path:file, content:'CQgH', encoding:'base64' }) });
      check(outside.ok, 'sound recording external writer commits');
      button.click();
      try { await wait(() => host.textContent.includes('Recording captured but not saved'), 'sound recording conflict'); }
      catch (error) { throw Error(`${error.message}; sound UI: ${host.textContent}`); }
      const read = async name => Array.from(new Uint8Array(await fetch('/Notebook/' + name + '?' + Math.random()).then(response => response.arrayBuffer())));
      check(JSON.stringify(await read(file)) === '[9,8,7]' && session.isDirty() && stopped, 'simulated recording conflict retains captured bytes and releases track');
      window.confirm = () => true; window.prompt = () => 'conflict-copy-' + file; await window.saveCurrentFile();
      check(JSON.stringify(await read('conflict-copy-' + file)) === '[12,13]' && session.isDirty(), 'simulated recording conflict copy preserves capture');
    } finally {
      if (getDescriptor) Object.defineProperty(devices, 'getUserMedia', getDescriptor); else delete devices.getUserMedia;
      window.MediaRecorder = previousRecorder; window.confirm = confirm; window.prompt = prompt; window.alert = alert; dispose();
    }
  }
  {
    const file = 'gerber.bin';
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:file });
    const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), 'Gerber host');
    await wait(() => host.__nvFamilyBinaryContext, 'Gerber initial editor');
    host.__nvFamilyBinaryContext.destroy();
    const editor = await import('/PanelInstances/EditorPanels/GraphicalEditors/GerberFamilyEditor.mjs');
    const session = await editor.renderEditor(file, host), input = host.querySelector('#gerber-source-editor');
    const edit = value => { input.value = value; input.dispatchEvent(new InputEvent('input', { bubbles:true })); };
    edit('G04 toolbar*\nM02*\n');
    check(session.isDirty() && window.NodevisionState.fileIsDirty, 'Gerber edit publishes dirty state');
    host.querySelector('button[title="Save board source"]').click();
    await wait(async () => !session.isDirty() && await disk(file) === 'G04 toolbar*\nM02*\n', 'Gerber internal Save');
    check(!session.isDirty(), 'Gerber internal Save persists and clears dirty state');
    edit('G04 local*\nM02*\n');
    const oldFetch = window.fetch, oldAlert = window.alert; window.alert = () => {};
    window.fetch = (url, options) => String(url) === '/api/save' ? Promise.resolve(new Response('{}', { status:503 })) : oldFetch(url, options);
    try { check(await window.saveCurrentFile() === false && session.isDirty() && await disk(file) === 'G04 toolbar*\nM02*\n', 'Gerber failed save preserves edit and disk'); }
    finally { window.fetch = oldFetch; window.alert = oldAlert; }
    let release;
    window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => { release = () => resolve(oldFetch(url, options)); }) : oldFetch(url, options);
    try {
      const pending = window.saveCurrentFile(); await wait(() => release, 'Gerber held save');
      edit('G04 later*\nM02*\n'); release(); await pending;
    } finally { window.fetch = oldFetch; }
    check(session.isDirty() && await disk(file) === 'G04 local*\nM02*\n', 'Gerber later edit stays dirty during save');
    check(await window.saveCurrentFile() && await disk(file) === 'G04 later*\nM02*\n', 'Gerber later edit persists');
    edit('G04 conflict*\nM02*\n');
    const outside = await fetch('/api/save', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ path:file, content:'external', encoding:'utf8' }) });
    check(outside.ok, 'Gerber external writer commits');
    const confirm = window.confirm, prompt = window.prompt, alert = window.alert; window.confirm = () => false; window.alert = () => {};
    try {
      check(await window.saveCurrentFile() === false && await disk(file) === 'external' && session.isDirty(), 'Gerber conflict retains local and external versions');
      window.confirm = () => true; window.prompt = () => 'conflict-copy-' + file; await window.saveCurrentFile();
      check(await disk('conflict-copy-' + file) === 'G04 conflict*\nM02*\n' && session.isDirty(), 'Gerber conflict copy preserves local text');
    } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; }
    const save = window.saveMDFile; host.__nvActiveEditorCleanup();
    check(await save() === false, 'Gerber disposed owner cannot save');
  }
  {
    const file = 'equation.bin';
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:file });
    const host = await wait(() => cell.querySelector('[data-nv-graphical-editor-root="true"]'), 'equation host');
    await wait(() => host.__nvFamilyBinaryContext, 'equation initial editor');
    host.__nvFamilyBinaryContext.destroy();
    const previousMathJax = window.MathJax; window.MathJax = { typesetPromise:() => Promise.resolve() };
    const editor = await import('/PanelInstances/EditorPanels/GraphicalEditors/LaTeXeditor.mjs');
    const session = await editor.renderEditor(file, host), input = host.querySelector('#latex-equation-editor');
    input.value = 'x-y'; input.dispatchEvent(new InputEvent('input', { bubbles:true }));
    check(session.isDirty() && window.NodevisionState.fileIsDirty, 'equation edit publishes dirty state');
    check(await window.saveCurrentFile() && await disk(file) === 'x-y', 'equation save persists text');
    input.value = 'local'; input.dispatchEvent(new InputEvent('input', { bubbles:true }));
    const outside = await fetch('/api/save', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ path:file, content:'external', encoding:'utf8' }) });
    check(outside.ok, 'equation external writer commits');
    const confirm = window.confirm, prompt = window.prompt, alert = window.alert; window.confirm = () => false; window.alert = () => {};
    try {
      check(await window.saveCurrentFile() === false && await disk(file) === 'external' && input.value === 'local' && session.isDirty(), 'equation conflict preserves both versions');
      window.confirm = () => true; window.prompt = () => 'conflict-copy-' + file;
      await window.saveCurrentFile();
      check(await disk('conflict-copy-' + file) === 'local' && session.isDirty(), 'equation conflict copy preserves local text');
    } finally { window.confirm = confirm; window.prompt = prompt; window.alert = alert; window.MathJax = previousMathJax; }
    const save = window.saveMDFile; session.destroy(); check(await save() === false, 'equation disposed owner cannot save');
  }
  const tabs = await import('/panels/panelTabs.mjs');
  {
    const file = 'same-document.pgn';
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:file });
    const first = await wait(() => cell.__nvPanelTabs?.tabs.find(tab => tab.contentElement.querySelector('#markdown-editor')), 'first document owner');
    await wait(() => first.contentElement.querySelector('[data-nv-graphical-editor-root="true"]')?.__nvFamilyTextContext, 'first document session');
    const picker = await wait(() => first.contentElement.querySelector('input[type="file"]'), 'first document replacement');
    const transfer = new DataTransfer(); transfer.items.add(new File(['first replacement'], 'first.pgn'));
    picker.files = transfer.files; picker.dispatchEvent(new Event('change', { bubbles:true }));
    await wait(() => first.contentElement.textContent.includes('Ready: first.pgn'), 'first document selection');
    const firstSave = window.saveMDFile;
    const second = await window.__nvOpenPanelTab(cell, 'GraphicalEditor', 'EditorPanel', { filePath:file, allowDuplicateTab:true });
    const secondInput = await wait(() => second.contentElement.querySelector('#markdown-editor'), 'second document owner');
    await wait(() => second.contentElement.querySelector('[data-nv-graphical-editor-root="true"]')?.__nvFamilyTextContext, 'second document session');
    secondInput.value = 'second session'; secondInput.dispatchEvent(new InputEvent('input', { bubbles:true }));
    check(await firstSave() === false && await disk(file) === '[Event "original"]', 'inactive document replacement owner cannot save');
    check(await window.saveCurrentFile() && await disk(file) === 'second session', 'active document owner saves its own content');
    tabs.activatePanelTab(cell, first.tabId);
    const confirm = window.confirm, alert = window.alert; window.confirm = () => false; window.alert = () => {};
    try { check(await window.saveCurrentFile() === false && await disk(file) === 'second session' && window.NodevisionState.fileIsDirty, 'stale document replacement owner retains its selection'); }
    finally { window.confirm = confirm; window.alert = alert; }
    check(tabs.closePanelTab(cell, first.tabId, { force:true }) && await firstSave() === false, 'closed document replacement owner cannot save');
  }
  {
    const file = 'pending-owner.pgn';
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:file });
    const first = await wait(() => cell.__nvPanelTabs?.tabs.find(tab => tab.contentElement.querySelector('#markdown-editor')), 'pending document owner');
    await wait(() => first.contentElement.querySelector('[data-nv-graphical-editor-root="true"]')?.__nvFamilyTextContext, 'pending document session');
    const picker = first.contentElement.querySelector('input[type="file"]'), transfer = new DataTransfer();
    transfer.items.add(new File(['one'], 'pending.pgn')); picker.files = transfer.files; picker.dispatchEvent(new Event('change', { bubbles:true }));
    await wait(() => first.contentElement.textContent.includes('Ready: pending.pgn'), 'pending document upload');
    const originalFetch = window.fetch; let release;
    window.fetch = (url, options) => String(url) === '/api/save' ? new Promise(resolve => { release = () => resolve(originalFetch(url, options)); }) : originalFetch(url, options);
    try {
      const pending = window.saveCurrentFile(); await wait(() => release, 'held owner save');
      const second = await window.__nvOpenPanelTab(cell, 'GraphicalEditor', 'EditorPanel', { filePath:file, allowDuplicateTab:true });
      const secondInput = await wait(() => second.contentElement.querySelector('#markdown-editor'), 'new active document owner');
      await wait(() => second.contentElement.querySelector('[data-nv-graphical-editor-root="true"]')?.__nvFamilyTextContext, 'new active document session');
      const status = await import('/StatusBar.mjs'); status.setWordCountVisibility(true);
      secondInput.value = 'one two three four five'; secondInput.dispatchEvent(new InputEvent('input', { bubbles:true }));
      const before = document.getElementById('status-words').textContent;
      release(); await pending;
      check(before.includes('5') && document.getElementById('status-words').textContent === before && window.NodevisionState.fileIsDirty, 'inactive replacement completion preserves active owner word count and dirty state');
    } finally { window.fetch = originalFetch; }
  }
  for (const file of ['same.txt', 'same.xml']) {
    const xml = file.endsWith('.xml'), firstValue = xml ? '<root>first</root>' : 'first session', secondValue = xml ? '<root>second</root>' : 'second session';
    const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:file });
    const first = await wait(() => cell.__nvPanelTabs?.tabs.find(tab => tab.contentElement.querySelector('#markdown-editor')), file + ' first tab');
    const firstInput = first.contentElement.querySelector('#markdown-editor');
    firstInput.value = firstValue; firstInput.dispatchEvent(new InputEvent('input', { bubbles:true }));
    const firstSave = window.saveMDFile;
    const second = await window.__nvOpenPanelTab(cell, 'GraphicalEditor', 'EditorPanel', { filePath:file, allowDuplicateTab:true });
    const secondInput = await wait(() => second.contentElement.querySelector('#markdown-editor'), file + ' second tab');
    secondInput.value = secondValue; secondInput.dispatchEvent(new InputEvent('input', { bubbles:true }));
    check(await firstSave() === false && await disk(file) !== firstValue, file + ' inactive owner cannot save');
    tabs.activatePanelTab(cell, first.tabId);
    check(window.getEditorMarkdown() === firstValue && window.NodevisionState.fileIsDirty, file + ' first owner restores dirty buffer');
    check(await window.saveCurrentFile() && await disk(file) === firstValue, file + ' first owner saves its own buffer');
    tabs.activatePanelTab(cell, second.tabId);
    check(window.getEditorMarkdown() === secondValue && window.NodevisionState.fileIsDirty, file + ' second owner restores dirty buffer');
    const previousConfirm = window.confirm, previousAlert = window.alert;
    window.confirm = () => false; window.alert = () => {};
    let stale; try { stale = await window.saveCurrentFile(); } finally { window.confirm = previousConfirm; window.alert = previousAlert; }
    check(stale === false && await disk(file) === firstValue && secondInput.value === secondValue && window.NodevisionState.fileIsDirty, file + ' simultaneous stale owner retains its edits');
    const disposedSave = window.saveMDFile;
    check(tabs.closePanelTab(cell, second.tabId, { force:true }), file + ' second owner closes');
    check(await disposedSave() === false && await disk(file) === firstValue, file + ' disposed owner cannot save');
    tabs.activatePanelTab(cell, first.tabId);
    check(window.getEditorMarkdown() === firstValue && !window.NodevisionState.fileIsDirty, file + ' first owner remains active and clean');
  }
  return { checks };
  } catch (error) {
    throw Error(`After ${checks.length} checks (last: ${checks.at(-1) || 'none'}): ${error?.stack || error}`);
  }
})()

// Nodevision/scripts/family-persistence-browser.mjs
// Verify representative text and XML family edits in the authenticated production workspace.
(async () => {
  const checks = [], pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (condition, message) => { if (!condition) throw Error(message); checks.push(message); };
  const wait = async (predicate, message) => { for (let i = 0; i < 400; i++) { const value = await predicate(); if (value) return value; await pause(25); } throw Error('Timeout: ' + message); };
  const login = document.querySelector('#login-form'); login.elements.username.value = 'admin'; login.elements.password.value = 'admin'; login.requestSubmit();
  await wait(() => !document.querySelector('#app-shell')?.classList.contains('hidden'), 'authentication');
  const workspace = await import('/panels/workspace.mjs');
  const disk = async file => fetch('/Notebook/' + file + '?' + Math.random(), { cache:'no-store' }).then(response => response.text());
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
  const tabs = await import('/panels/panelTabs.mjs');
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
})()

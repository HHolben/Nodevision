// Nodevision/scripts/control-mapping-browser.mjs
// Exercise persisted Save mapping through the production Controls panel in a disposable browser.
(async () => {
  const phase = __PHASE__, checks = [], pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (value, message) => { if (!value) throw Error(message); checks.push(message); };
  const until = async (fn, message) => { for (let i=0;i<300;i++) { const value=fn(); if(value) return value; await pause(50); } throw Error(message); };
  const login = document.querySelector('#login-form');
  if (login && !document.querySelector('#app-shell') || document.querySelector('#app-shell')?.classList.contains('hidden')) {
    login.elements.username.value='admin'; login.elements.password.value='admin'; login.requestSubmit();
  }
  await until(() => document.querySelector('#app-shell') && !document.querySelector('#app-shell').classList.contains('hidden'), 'Authentication did not finish');
  const workspace = await import('/panels/workspace.mjs');
  const cell = await workspace.replaceWorkspaceWithPanel('GraphicalEditor', { panelClass:'EditorPanel', filePath:'mapping.html' });
  const root = await until(() => cell.querySelector('#wysiwyg'), 'HTML editor did not open');
  const registry = await import('/Commands/NodevisionCommandRegistry.mjs');
  const mapping = () => registry.getNodevisionCommandDefinition('editor.save').defaultShortcut;
  const openMappings = async () => {
    const settings = document.querySelector('#global-toolbar [data-heading="Settings"] > button');
    check(settings, 'Settings menu is present'); settings.click();
    const button = await until(() => document.querySelector('[data-heading="Control Mappings"] > button'), 'Control Mappings menu item missing');
    button.click();
    return await until(() => document.querySelector('.panel[data-instance-name="ControlsPanel"] .nv-controls-save-mapping'), 'Control Mappings editor missing');
  };
  const submit = (form, value) => { form.querySelector('input').value=value; form.requestSubmit(); return form.querySelector('[role="status"]').textContent; };
  const shortcutSave = async (key, modifiers) => {
    let requests=0, calls=0, release, operation;
    const originalFetch=window.fetch, originalSave=window.saveCurrentFile, locationBefore=location.href;
    window.fetch=(url,options) => String(url)==='/api/save' && JSON.parse(options.body).path==='mapping.html'
      ? (requests++, new Promise(resolve => { release=()=>resolve(originalFetch(url,options)); })) : originalFetch(url,options);
    window.saveCurrentFile=(...args) => { calls++; return operation=originalSave(...args); };
    try {
      root.focus();
      const send = (options={}) => root.dispatchEvent(new KeyboardEvent('keydown',{key,...modifiers,...options,bubbles:true,cancelable:true}));
      check(send({key:'s',ctrlKey:true,shiftKey:false}) && calls===0, 'Former Ctrl+S does not invoke Save');
      check(!send(), 'Customized shortcut is consumed');
      await until(() => release, 'Customized shortcut did not start a save');
      send(); send({repeat:true}); await pause(60);
      check(calls===1 && requests===1, 'Repeated shortcuts produce one logical save and one document write');
      release(); check(await operation === true, 'Customized shortcut saves successfully');
      check(location.href===locationBefore && cell.__nvHtmlEditorContext?.getEditorElement()===root, 'Save preserves the active editor and location');
    } finally { window.fetch=originalFetch; window.saveCurrentFile=originalSave; }
  };
  if (phase==='configure') {
    const form=await openMappings();
    localStorage.setItem('nodevision.controlMappings', JSON.stringify({ 'other.command':'G' }));
    localStorage.setItem('mapping-test-unrelated','preserved');
    check(/modified/i.test(submit(form,'S')) && mapping()==='Ctrl/Cmd+S', 'Invalid shortcut is rejected');
    check(/reserved/i.test(submit(form,'Ctrl/Cmd+Z')) && mapping()==='Ctrl/Cmd+S', 'Conflicting editing shortcut is rejected');
    check(/already assigned/i.test(submit(form,'Ctrl/Cmd+C')) || /reserved/i.test(form.querySelector('[role="status"]').textContent), 'Duplicate shortcut is rejected');
    const proto=Storage.prototype, descriptor=Object.getOwnPropertyDescriptor(proto,'setItem');
    try { Object.defineProperty(proto,'setItem',{...descriptor,value(){throw Error('storage denied');}}); check(/storage denied/.test(submit(form,'Ctrl/Cmd+Shift+F')) && mapping()==='Ctrl/Cmd+S', 'Failed persistence leaves the active mapping unchanged'); }
    finally { Object.defineProperty(proto,'setItem',descriptor); }
    check(/saved/i.test(submit(form,'Ctrl/Cmd+Shift+F')) && mapping()==='Ctrl/Cmd+Shift+F', 'Customized mapping is saved from Settings');
    check(JSON.parse(localStorage.getItem('nodevision.controlMappings'))['other.command']==='G' && localStorage.getItem('mapping-test-unrelated')==='preserved', 'Unrelated settings are preserved');
    form.closest('.panel').remove();
    root.insertAdjacentHTML('beforeend','<p>Saved using configured shortcut</p>'); root.dispatchEvent(new InputEvent('input',{bubbles:true}));
    await shortcutSave('f',{ctrlKey:true,shiftKey:true});
    check((await fetch('/Notebook/mapping.html?configured',{cache:'no-store'}).then(response=>response.text())).includes('Saved using configured shortcut'), 'Configured shortcut persists document content');
  } else if (phase==='source') {
    const sourceCell=await workspace.replaceWorkspaceWithPanel('CodeEditor',{panelClass:'EditorPanel',filePath:'mapping.txt'});
    const editor=await until(()=>window.monacoEditor?.__nvCodeRevisionSession?.filePath==='mapping.txt' && window.monacoEditor,'Source editor did not open');
    editor.setValue('Source edit saved with configured shortcut'); editor.focus();
    window.__nvMappingSourceCalls=0; const saved=window.saveCurrentFile;
    window.saveCurrentFile=(...args)=>{window.__nvMappingSourceCalls++;return saved(...args);};
    check(sourceCell.isConnected && editor.hasTextFocus(), 'Source editor is focused for physical key events');
  } else if (phase==='reload' || phase==='restart') {
    check(mapping()==='Ctrl/Cmd+Shift+F', `Customized mapping survives ${phase}`);
    await shortcutSave('f',{ctrlKey:true,shiftKey:true});
    check((await fetch('/Notebook/mapping.html?reopened',{cache:'no-store'}).then(response=>response.text())).includes('Saved using configured shortcut'), 'Reopened document retains saved content');
    if (phase==='restart') {
      const form=await openMappings(); form.querySelector('button[type="button"]').click();
      check(mapping()==='Ctrl/Cmd+S' && /saved/i.test(form.querySelector('[role="status"]').textContent), 'Default mapping restored through Settings');
      check(JSON.parse(localStorage.getItem('nodevision.controlMappings'))['other.command']==='G', 'Restoration preserves other mappings');
    }
  } else {
    check(mapping()==='Ctrl/Cmd+S', 'Restored default survives a further reload');
    check(localStorage.getItem('mapping-test-unrelated')==='preserved', 'Unrelated browser setting survives reload and restart');
  }
  return { phase, checks };
})()

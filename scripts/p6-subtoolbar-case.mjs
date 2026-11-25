(async () => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (check, label) => { for (let i = 0; i < 500; i++) { if (check()) return; await pause(20); } throw Error('Timed out: ' + label); };
  const form = document.querySelector('#login-form');
  form.elements.username.value = 'admin'; form.elements.password.value = 'admin'; form.requestSubmit();
  await wait(() => !document.querySelector('#app-shell').classList.contains('hidden'), 'login');
  await wait(() => document.querySelector('#global-toolbar .toolbar-main-button'), 'toolbar');
  const active = new Set();
  const add = window.addEventListener, remove = window.removeEventListener;
  window.addEventListener = function(type, listener, options) { if (type === 'nodevision-live-file-viewer-state') active.add(listener); return add.call(this, type, listener, options); };
  window.removeEventListener = function(type, listener, options) { if (type === 'nodevision-live-file-viewer-state') active.delete(listener); return remove.call(this, type, listener, options); };
  const toolbar = await import('/panels/createToolbar.mjs');
  const counts = [];
  for (let i = 0; i < 30; i++) {
    toolbar.showToolbarSubToolbar('File View', { force: true, toggle: false });
    await pause(80);
    counts.push(active.size);
  }
  if (counts.some(count => count !== 1)) throw Error('Sub-toolbar listener count grew: ' + JSON.stringify(counts));
  toolbar.showToolbarSubToolbar('Missing Toolbar Heading', { force: true, toggle: false });
  await pause(20);
  if (active.size !== 0) throw Error('Hidden sub-toolbar retained its listener');
  const discarded = document.createElement('div');
  discarded.__nvToolbarDiscarded = true;
  const widgets = await import('/panels/toolbarWidgets.mjs');
  await widgets.attachToolbarScript({ script: 'fileViewerLiveToggleWidget.mjs' }, discarded);
  if (active.size !== 0 || discarded.childElementCount !== 0) throw Error('A discarded widget host was initialized');
  return { counts, final: active.size, discardedHost: 'not initialized' };
})()

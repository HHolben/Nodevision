(async () => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const until = async (f, label) => { for (let i = 0; i < 1200; i++) { if (f()) return; await pause(20); } throw Error('Timeout: ' + label); };
  const form = document.querySelector('#login-form');
  form.elements.username.value = 'admin'; form.elements.password.value = 'admin'; form.requestSubmit();
  await until(() => !document.querySelector('#app-shell').classList.contains('hidden'), 'login');
  const workspace = await import('/panels/workspace.mjs');
  const tabs = await import('/panels/panelTabs.mjs');
  const cell = await workspace.replaceWorkspaceWithPanel('FileManager', { panelClass: 'InfoPanel' });
  await until(() => document.querySelector('#file-list [data-full-path="p2-100000.wav"]'), 'file manager fixture');
  const logs = window.__p2 = [];
  const fetch0 = window.fetch;
  window.fetch = async (...args) => { const url = String(args[0]); if (!url.includes('.wav')) return fetch0(...args); const start = performance.now(); try { const response = await fetch0(...args); logs.push({name:'fetch-headers',url,start,ms:performance.now()-start}); return response; } catch(e) { logs.push({name:'fetch-error',url,start,ms:performance.now()-start}); throw e; } };
  const long = []; new PerformanceObserver(list => long.push(...list.getEntries().map(e => ({start:e.startTime, ms:e.duration})))).observe({type:'longtask'});
  const selected = document.querySelector('#file-list [data-full-path="p2-100000.wav"]');
  const selectionStart = performance.now(); selected.click(); await pause(200);
  const selection = {ms: performance.now()-selectionStart, selected: window.selectedFilePath || window.currentActiveFilePath || null};
  const samples = [];
  const snapshot = () => ({dom:document.querySelectorAll('*').length, canvas:document.querySelectorAll('canvas').length, audio:document.querySelectorAll('audio').length, heap:performance.memory?.usedJSHeapSize});
  const ready = tab => tab.contentElement.textContent.includes('Waveform ready');
  const measure = async (name, fn, condition) => { const start=performance.now(), mark=logs.length, longMark=long.length; await fn(); if(condition) await until(condition,name); await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); samples.push({name,ms:performance.now()-start,events:logs.slice(mark),long:long.slice(longMark),resources:snapshot()}); };
  for (const frames of [100000,1000000,5000000]) {
    const path = `p2-${frames}.wav`;
    let viewer, editor;
    await measure(`${frames}:viewer-open`, async () => { viewer=await window.__nvOpenPanelTab(cell,'FileView','ViewPanel',{filePath:path,allowDuplicateTab:true}); }, () => viewer && ready(viewer));
    const viewRoot=viewer.contentElement.querySelector('[data-nv-file-view-root]');
    await measure(`${frames}:editor-new`, async () => { editor=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:path,allowDuplicateTab:true}); }, () => editor && ready(editor));
    const editorCanvas=editor.contentElement.querySelector('canvas');
    for (let i=0;i<10;i++) {
      await measure(`${frames}:to-view`, () => tabs.activatePanelTab(cell,viewer.tabId));
      await measure(`${frames}:to-retained-editor`, () => tabs.activatePanelTab(cell,editor.tabId));
    }
    const retained = {viewer:viewRoot===viewer.contentElement.querySelector('[data-nv-file-view-root]'),editor:editorCanvas===editor.contentElement.querySelector('canvas')};
    await measure(`${frames}:editor-close`, () => tabs.closePanelTab(cell,editor.tabId,{force:true}));
    await measure(`${frames}:editor-reopen`, async () => { editor=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:path,allowDuplicateTab:true}); }, () => editor && ready(editor));
    samples.push({name:`${frames}:retention`,retained});
    if (frames === 100000) for (let i=0;i<10;i++) {
      await measure(`${frames}:cycle-close`, () => tabs.closePanelTab(cell,editor.tabId,{force:true}));
      await measure(`${frames}:cycle-open`, async () => { editor=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:path,allowDuplicateTab:true}); }, () => editor && ready(editor));
    }
    tabs.closePanelTab(cell,editor.tabId,{force:true}); tabs.closePanelTab(cell,viewer.tabId,{force:true});
  }
  return {selection,samples};
})()

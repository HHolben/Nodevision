(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms));const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell').classList.contains('hidden');i++)await pause(25);
 const toolbar=await import('/panels/createToolbar.mjs');await toolbar.createToolbar();const workspace=await import('/panels/workspace.mjs'),tabs=await import('/panels/panelTabs.mjs');
 const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'cursor-empty.mid'}),first=cell.__nvPanelTabs.tabs.find(t=>t.tabId===cell.__nvPanelTabs.activeTabId),results=[];
 for(const count of [1000,10000]) {
  const tab=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:`midi-${count}.mid`,allowDuplicateTab:true}),root=tab.contentElement.querySelector('#midi-editor-root'),host=root.querySelector('#vf-renderer');root.focus();
  const initial=host.querySelector('.vf-stavenote'),before=Array.from(new Uint8Array(window.getEditorMIDI())).join();window.__midiScoreProfile=[];window.__nvSvgLinePointerProbe=[];const samples=[];
  for(let i=0;i<1000;i++){const start=performance.now();root.dispatchEvent(new KeyboardEvent('keydown',{key:i%2?'ArrowLeft':'ArrowRight',bubbles:true,cancelable:true}));samples.push(performance.now()-start);}
  if(!initial.isConnected||window.__midiScoreProfile.some(x=>['scoreView','parseAndIndexes','layout','mountVisible','format','svgDraw','orderedIndex','intervalIndex'].includes(x.stage)))throw Error('Caret movement rebuilt score '+count);
  if(window.__nvSvgLinePointerProbe.some(x=>x.label==='toolbar:updateToolbarState:start'))throw Error('Caret movement rebuilt toolbar '+count);
  if(Array.from(new Uint8Array(window.getEditorMIDI())).join()!==before)throw Error('Caret movement modified the score '+count);
  samples.sort((a,b)=>a-b);results.push({count,medianMs:samples[500],p95Ms:samples[950]});window.__midiScoreProfile=null;window.__nvSvgLinePointerProbe=null;
  tabs.activatePanelTab(cell,first.tabId);tabs.closePanelTab(cell,tab.tabId,{force:true});
 }
 return {passed:true,results};
})()

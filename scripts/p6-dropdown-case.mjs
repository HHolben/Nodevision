(async () => {
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  const wait=async(f,label)=>{for(let i=0;i<1000;i++){if(f())return;await sleep(20)}throw Error('Timeout: '+label)};
  const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
  await wait(()=>!document.querySelector('#app-shell').classList.contains('hidden'),'login');
  const workspace=await import('/panels/workspace.mjs');
  const cell=await workspace.replaceWorkspaceWithPanel('FileManager',{panelClass:'InfoPanel'});
  const tabs={};window.__p2=[];const requests=[];const nativeFetch=window.fetch;
  window.fetch=(...args)=>{if(/\.(wav|mid)(?:\?|$)/.test(String(args[0])))requests.push(String(args[0]));return nativeFetch(...args)};
  const open=async(key,panel,path)=>{tabs[key]=await window.__nvOpenPanelTab(cell,panel,panel==='FileView'?'ViewPanel':'EditorPanel',{filePath:path,allowDuplicateTab:true});};
  await open('wavView','FileView','p2-100000.wav');await wait(()=>tabs.wavView.contentElement.textContent.includes('Waveform ready'),'wav viewer');
  await open('wavEdit','GraphicalEditor','p2-100000.wav');await wait(()=>tabs.wavEdit.contentElement.textContent.includes('Waveform ready'),'wav editor');
  await open('midiView','FileView','midi-100.mid');await open('midiEdit','GraphicalEditor','midi-100.mid');await wait(()=>tabs.midiEdit.contentElement.querySelector('.vf-stavenote'),'midi editor');
  const roots=Object.fromEntries(Object.entries(tabs).map(([k,t])=>[k,t.contentElement.querySelector(k.startsWith('wav')?'canvas':'svg')]));
  const changes=[];window.addEventListener('activePanelChanged',()=>changes.push(performance.now()));
  const samples=[], frame=()=>new Promise(requestAnimationFrame);
  async function click(key,mode) {
    const tab=tabs[key],label=cell.querySelector('.nv-panel-tab[data-nv-panel-tab-id="'+tab.tabId+'"] .nv-panel-tab-label');
    if(!label)throw Error('missing tab '+key);label.scrollIntoView({block:'nearest',inline:'nearest'});
    window.__p2=[];window.__nvSvgLinePointerProbe=[];requests.length=0;changes.length=0;const start=performance.now();label.click();const dispatched=performance.now()-start;
    await frame();await frame();const toolbar=document.querySelector('#global-toolbar');
    const visible=tab.contentElement.isConnected&&!tab.contentElement.hidden;
    if (key==='wavEdit' && (mode === 'closed' || mode === 'open')) { const calls=window.__p2.filter(event=>event.name==='updateToolbarState'); if(calls.length!==2 || window.NodevisionState.currentMode!=='GraphicalEditing' || window.NodevisionState.activeEditorFilePath!=='p2-100000.wav' || !visible) throw Error('WAV activation context or update count: '+JSON.stringify({count:calls.length,mode:window.NodevisionState.currentMode,path:window.NodevisionState.activeEditorFilePath,visible})); }
    if(requests.length || !visible || roots[key]!==tab.contentElement.querySelector(key.startsWith('wav')?'canvas':'svg')) throw Error('Activation reconstructed or lost '+key);
    samples.push({key,mode,dispatched,frames:performance.now()-start,toolbarReady:!!toolbar?.querySelector('button'),visible,events:window.__p2,stages:window.__nvSvgLinePointerProbe,requests:[...requests],changes:[...changes],retained:roots[key]===tab.contentElement.querySelector(key.startsWith('wav')?'canvas':'svg')});
  }
  async function cycle(mode){for(let i=0;i<2;i++)for(const key of ['wavView','wavEdit','midiView','midiEdit'])await click(key,mode)}
  await cycle('closed');
  await click('midiEdit','setup');window.NodevisionState.activeActionHandler('midiViewLayers');
  await wait(()=>document.querySelector('[data-midi-layer-track]'),'Layers through MIDI toolbar action');
  const layers=[...document.querySelectorAll('.panel-cell')].find(c=>c.querySelector('[data-midi-layer-track]'));
  const mutations=[];const observer=new MutationObserver(records=>mutations.push({time:performance.now(),count:records.length}));observer.observe(layers,{subtree:true,childList:true});
  await cycle('open');observer.disconnect();
  await click('wavEdit','verify'); await wait(()=>layers.querySelector('[data-waveform-transform="displayOffset"]'),'WAV Layers provider');
  const {getToolbarItemState}=await import('/panels/toolbarItemState.mjs');
  let reads=0;const observed={currentMode:'GraphicalEditing',get activeEditorFilePath(){reads++;return 'sample.wav'}};getToolbarItemState({},observed);if(reads>3)throw Error('File path repeatedly resolved: '+reads);
  const item={conditions:{activeFileIsCsv:true}};
  if(!getToolbarItemState(item,{currentMode:'GraphicalEditing',activeEditorFilePath:'sample.csv'}).visible || getToolbarItemState(item,{currentMode:'GraphicalEditing',activeEditorFilePath:'sample.wav'}).visible) throw Error('CSV toolbar context stale');
  const menu=document.querySelector('#global-toolbar [data-heading="Insert"]'); if(!menu) throw Error('Insert menu unavailable');
  const menuStart=performance.now();menu.dispatchEvent(new MouseEvent('mouseenter'));const menuMs=performance.now()-menuStart;
  if(!menu.querySelector('.toolbar-dropdown-panel[style*="block"]'))throw Error('Insert dropdown did not open');
  const openPanel=menu.querySelector('.toolbar-dropdown-panel');openPanel.style.display='none';const menuAgainStart=performance.now();menu.dispatchEvent(new MouseEvent('mouseenter'));const menuAgainMs=performance.now()-menuAgainStart;if(openPanel.style.display!=='block')throw Error('Repeated Insert dropdown did not open');

  await click('wavView','viewer-menu');
  if(window.NodevisionState.activeFileViewPath!=='p2-100000.wav')throw Error('WAV viewer context missing');
  const viewMenu=document.querySelector('#global-toolbar [data-heading="File"]');
  if(!viewMenu)throw Error('File menu unavailable immediately after WAV viewer activation');
  const viewerMenuStart=performance.now();viewMenu.dispatchEvent(new MouseEvent('mouseenter'));
  const viewerMenuMs=performance.now()-viewerMenuStart;
  if(!viewMenu.querySelector('.toolbar-dropdown-panel[style*="block"]'))throw Error('WAV viewer File dropdown failed to open');
  const importAnchor=viewMenu.querySelector('[data-heading="Import"]');
  if(!importAnchor)throw Error('Nested Import menu unavailable in WAV viewer');
  importAnchor.dispatchEvent(new MouseEvent('mouseenter'));
  const importPanel=importAnchor.querySelector(':scope > .toolbar-dropdown-panel');
  if(!importPanel || importPanel.style.display!=='block' || !importPanel.textContent.includes('From Phone'))throw Error('Nested Import menu did not rebuild');
  await click('wavEdit','verify');
  const toolbarModule=await import('/panels/createToolbar.mjs'),menuTrials=[];
  for(let i=0;i<10;i++) {
    toolbarModule.updateToolbarState({hasEditableSelection:i%2===0},{rebuildDropdowns:false});
    const anchor=document.querySelector('#global-toolbar [data-heading="Insert"]');if(!anchor)throw Error('Insert absent after context update');
    const start=performance.now();anchor.dispatchEvent(new MouseEvent('mouseenter'));const first=performance.now()-start;
    const panel=anchor.querySelector('.toolbar-dropdown-panel');if(!panel||panel.style.display!=='block')throw Error('Dirty Insert menu missing');
    panel.style.display='none';const next=performance.now();anchor.dispatchEvent(new MouseEvent('mouseenter'));const repeat=performance.now()-next;
    if(panel.style.display!=='block')throw Error('Repeated menu missing');menuTrials.push({first,repeat});
  }
  toolbarModule.updateToolbarState({hasEditableSelection:false},{rebuildDropdowns:false});
  for (const [path, expected] of [['sample.ino', true], ['sample.wav', false]]) {
    toolbarModule.updateToolbarState({currentMode:'Default',selectedFile:path,activeFileViewPath:path},{rebuildDropdowns:false});
    const fileAnchor=document.querySelector('#global-toolbar [data-heading="File"]');
    fileAnchor.dispatchEvent(new MouseEvent('mouseenter'));
    const panel=fileAnchor.querySelector(':scope > .toolbar-dropdown-panel');
    if(!panel || Boolean(panel.querySelector('[data-heading="Flash Board"]'))!==expected)throw Error('File-type menu condition stale for '+path);
  }
  window.NodevisionToolbarConditions ||= {};
  const oldResolver=window.NodevisionToolbarConditions.activeFileIsIno;
  for (const enabled of [true, false]) {
    window.NodevisionToolbarConditions.activeFileIsIno=()=>enabled;
    toolbarModule.updateToolbarState({},{rebuildDropdowns:false});
    const fileAnchor=document.querySelector('#global-toolbar [data-heading="File"]');fileAnchor.dispatchEvent(new MouseEvent('mouseenter'));
    if(Boolean(fileAnchor.querySelector('[data-heading="Flash Board"]'))!==enabled)throw Error('Custom menu condition stale');
  }
  window.NodevisionToolbarConditions.activeFileIsIno=()=>true;
  toolbarModule.updateToolbarState({},{rebuildDropdowns:false});
  const liveFile=document.querySelector('#global-toolbar [data-heading="File"]');liveFile.dispatchEvent(new MouseEvent('mouseenter'));
  if(!liveFile.querySelector('[data-heading="Flash Board"]'))throw Error('Dynamic condition setup failed');
  liveFile.dispatchEvent(new MouseEvent('mouseleave'));await sleep(550);
  if(liveFile.querySelector(':scope > .toolbar-dropdown-panel')?.style.display!=='none')throw Error('Dynamic test menu did not close');
  window.NodevisionToolbarConditions.activeFileIsIno=()=>false;
  liveFile.dispatchEvent(new MouseEvent('mouseenter'));
  if(liveFile.querySelector('[data-heading="Flash Board"]'))throw Error('Custom condition remained stale after menu closed');
  const reopenTrials=[];
  for(let i=0;i<5;i++) {
    const edit=document.querySelector('#global-toolbar [data-heading="Edit"]');edit.dispatchEvent(new MouseEvent('mouseenter'));
    if(liveFile.querySelector(':scope > .toolbar-dropdown-panel')?.style.display!=='none')throw Error('Unrelated menu did not close File');
    const reopenStart=performance.now();liveFile.dispatchEvent(new MouseEvent('mouseenter'));reopenTrials.push(performance.now()-reopenStart);
    if(liveFile.querySelector('[data-heading="Flash Board"]'))throw Error('Reopened menu showed stale condition');
  }
  if(oldResolver)window.NodevisionToolbarConditions.activeFileIsIno=oldResolver;else delete window.NodevisionToolbarConditions.activeFileIsIno;
  await click('wavEdit','dynamic-restore');
  const field=layers.querySelector('[data-waveform-transform="displayOffset"]'); field.value='0.25';field.dispatchEvent(new Event('change',{bubbles:true}));
  if (layers.querySelector('[data-waveform-transform="displayOffset"]')?.value !== '0.25') throw Error('WAV Layers transformation failed');
  const zoom=tabs.wavEdit.contentElement.querySelector('[data-waveform-action="Zoom time in"]');if(!zoom) throw Error('WAV zoom control unavailable');zoom.click();await frame();await frame();
  await click('midiEdit','verify');await wait(()=>layers.querySelector('[data-midi-layer-track]'),'MIDI Layers provider');
  const track=layers.querySelector('[data-midi-layer-track] button[title="Select layer"]');if(!track)throw Error('MIDI track control unavailable');track.click();
  const {closePanelTab}=await import('/panels/panelTabs.mjs');
  await open('wavOther','GraphicalEditor','p2-1000000.wav'); await wait(()=>tabs.wavOther.contentElement.textContent.includes('Waveform ready'),'second WAV');
  const second=cell.querySelector('.nv-panel-tab[data-nv-panel-tab-id="'+tabs.wavEdit.tabId+'"] .nv-panel-tab-label');second.click();
  if(window.NodevisionState.activeEditorFilePath!=='p2-100000.wav')throw Error('WAV editor context not restored');
  if(!closePanelTab(cell,tabs.wavOther.tabId,{force:true}))throw Error('inactive WAV close failed');
  await open('midiOther','GraphicalEditor','midi-1000.mid');await wait(()=>tabs.midiOther.contentElement.querySelector('.vf-stavenote'),'second MIDI');
  if(!closePanelTab(cell,tabs.midiOther.tabId,{force:true}))throw Error('active MIDI close failed');
  return {menuMs,menuAgainMs,viewerMenuMs,reopenTrials,menuTrials,samples,layers:{opened:!!layers,mutations},checks:['WAV Layers transformation','WAV zoom','MIDI Layers track selection','independent WAV editors','inactive WAV close','active MIDI close'],fixture:'100k stereo WAV, 100-note MIDI', userAction:'HTMLElement.click'};
})()

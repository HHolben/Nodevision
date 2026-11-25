(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms)),tick=()=>new Promise(requestAnimationFrame);
 const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell').classList.contains('hidden');i++)await pause(25);
 if(document.querySelector('#app-shell').classList.contains('hidden'))throw Error('workspace login timeout');
 const toolbar=await import('/panels/createToolbar.mjs');await toolbar.createToolbar();
 const workspace=await import('/panels/workspace.mjs'),tabs=await import('/panels/panelTabs.mjs');
 const {parseMidiDocument}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs');
 const checks=[],performanceResults=[],check=(v,msg)=>{if(!v)throw Error(msg);checks.push(msg);};
 const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'cursor-empty.mid'});
 const active=()=>cell.__nvPanelTabs.tabs.find(t=>t.tabId===cell.__nvPanelTabs.activeTabId);
 const root=()=>active().contentElement.querySelector('#midi-editor-root'),renderer=()=>root().querySelector('#vf-renderer'),cursor=()=>renderer().querySelector('[data-midi-cursor]');
 const midi=()=>parseMidiDocument(window.getEditorMIDI()),notes=()=>midi().notes;
 const key=(key,ctrl=false,shift=false,target=root())=>{target.focus();const e=new KeyboardEvent('keydown',{key,ctrlKey:ctrl,shiftKey:shift,bubbles:true,cancelable:true});target.dispatchEvent(e);return e.defaultPrevented;};
 const pick=(i,shift=false)=>{const host=renderer(),g=host.querySelectorAll('.vf-stavenote')[i],r=(g.querySelector('.vf-notehead')||g).getBoundingClientRect();window.__midiPick={rect:[r.x,r.y,r.width,r.height],host:host.getBoundingClientRect().toJSON()};host.setPointerCapture=()=>{};const p={clientX:r.x+r.width/2,clientY:r.y+r.height/2,pointerId:11,button:0,shiftKey:shift,bubbles:true};host.dispatchEvent(new PointerEvent('pointerdown',p));host.dispatchEvent(new PointerEvent('pointerup',p));};
 const heading=async name=>{
  const wrapper=document.querySelector('[data-heading="'+name+'"]'),button=wrapper?.querySelector(':scope > button');
  if(!button||button.disabled)throw Error('Unavailable toolbar action '+name+'; headings: '+Array.from(document.querySelectorAll('[data-heading]')).map(e=>e.dataset.heading).join(','));
  checks.push('Toolbar '+name+' available');if(button.getAttribute('aria-haspopup')==='menu')wrapper.dispatchEvent(new MouseEvent('mouseenter'));else button.click();await pause(0);
 };
 const insert=async name=>{await heading('Insert');await heading('Note');await heading(name+' Note');};
 check(cursor()&&cursor().firstChild.getAttribute('stroke')==='#00a83b','Empty score has green cursor');
 check(+cursor().firstChild.getAttribute('y2')>=52,'Cursor spans five staff lines');
 check(!root().querySelector('select')&&!Array.from(root().querySelectorAll('button')).some(b=>['Insert Note','Insert Rest','Save','Record Melody'].includes(b.textContent)),'Redundant editor toolbar removed');
 for(const [name,duration] of [['Whole',384],['Half',192],['Quarter',96],['Eighth',48]]){const before=notes().length;await insert(name);check(notes().length===before+1&&notes().at(-1).off.tick-notes().at(-1).on.tick===duration,'PPQN96 '+name+' insertion');check(cursor(),'Insertion advances visible cursor');}
 check(+cursor().dataset.rank===4&&+cursor().dataset.tick===720,'Cursor exact insertion boundary');
 key('ArrowLeft');check(+cursor().dataset.rank===3,'Left cursor navigation');
 key('Backspace');check(notes().length===3&&+cursor().dataset.tick===576,'Backspace removes only preceding quarter note');check(notes().at(-1).on.tick===672,'Backspace is non-ripple');
 key('z',true);check(notes().length===4&&+cursor().dataset.tick===672,'Backspace undo restores cursor');key('y',true);check(notes().length===3&&+cursor().dataset.tick===576,'Backspace redo restores cursor');
 key('Backspace');check(notes().length===2&&+cursor().dataset.tick===384,'Repeated Backspace removes preceding half');key('z',true);key('z',true);check(notes().length===4,'Repeated Backspace transactions independently undo');
 const beforeDelete=Array.from(new Uint8Array(window.getEditorMIDI())).join();check(!key('Delete')&&Array.from(new Uint8Array(window.getEditorMIDI())).join()===beforeDelete,'Delete without selection is nondestructive');
 pick(0);check(!cursor(),'Selecting note hides cursor '+JSON.stringify({pick:window.__midiPick,selection:window.NodevisionState.midiSelectionCount,mode:window.NodevisionState.currentMode,status:root().querySelector('#midi-status').textContent}));pick(2,true);check(window.NodevisionState.midiSelectionCount===3,'Shift selects three notes');
 const keyboard=document.querySelector('[data-midi-command="delete"]');check(keyboard,'Virtual keyboard Delete exists');keyboard.click();check(notes().length===1&&cursor()&&+cursor().dataset.tick===0,'Virtual Delete clears selected group at earliest tick');
 key('z',true);check(notes().length===4&&window.NodevisionState.midiSelectionCount===3&&!cursor(),'Grouped undo restores selection');key('y',true);check(notes().length===1&&cursor(),'Grouped redo restores cursor');key('z',true);
 // A click on empty staff space clears the selection and chooses a boundary.
 const host=renderer(),r=host.getBoundingClientRect();host.dispatchEvent(new PointerEvent('pointerdown',{button:0,pointerId:12,bubbles:true,clientX:r.left+parseFloat(host.querySelector('svg:not([data-midi-cursor])').getAttribute('width'))-28,clientY:r.top+84}));host.dispatchEvent(new PointerEvent('pointerup',{pointerId:12,bubbles:true}));check(cursor(),'Empty staff click restores cursor');
 for(let i=0;i<4;i++)key('ArrowRight');
 const virtualBackspace=document.querySelector('[data-midi-command="backspace"]');check(virtualBackspace&&virtualBackspace.nextElementSibling===keyboard,'Keyboard deletion controls are at row end');const n=notes().length;virtualBackspace.click();check(notes().length===n-1,'Virtual Backspace removes preceding note');key('z',true);
 check(key('Backspace',false,false,virtualBackspace)&&notes().length===3,'Physical Backspace in virtual keyboard handles one deletion');key('z',true);check(notes().length===4,'Virtual keyboard physical deletion is undoable');
 for(const [ctrl,shift] of [[true,false],[false,true]]){const count=notes().length;key('a',ctrl,shift,virtualBackspace);check(notes().length===count,'Modified keyboard keys do not insert pitches');}
 const bytes=Array.from(new Uint8Array(window.getEditorMIDI())).join();const input=document.createElement('input');document.body.append(input);for(const k of ['Delete','Backspace','ArrowLeft','a']){check(!key(k,false,false,input),'Text field retains '+k);}check(Array.from(new Uint8Array(window.getEditorMIDI())).join()===bytes,'Text field shortcuts preserve MIDI');input.remove();
 const other=document.createElement('div');other.tabIndex=0;document.body.append(other);for(const k of ['Delete','Backspace','ArrowLeft','a'])check(!key(k,false,false,other),'Other panel retains '+k);other.remove();
 const dialog=document.createElement('dialog');dialog.textContent='Modal test';document.body.append(dialog);dialog.showModal();check(!key('Backspace'),'Modal blocks MIDI shortcuts');dialog.close();dialog.remove();
 check(Array.from(new Uint8Array(window.getEditorMIDI())).join()===bytes,'Focus isolation preserves MIDI');
 // File Save replacement is the actual existing application command.
 await heading('File');await heading('Save File');for(let i=0;i<100&&window.NodevisionState.fileIsDirty;i++)await pause(20);check(!window.NodevisionState.fileIsDirty,'File Save replaces editor Save');
 const saved=Array.from(new Uint8Array(await fetch('/Notebook/cursor-empty.mid').then(r=>r.arrayBuffer()))).join();check(saved===Array.from(new Uint8Array(window.getEditorMIDI())).join(),'File Save writes the active MIDI');
 const first=active(),firstCursorTick=cursor().dataset.tick;
 for(const count of [1000,50000]){
  const tab=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:'midi-'+count+'.mid',allowDuplicateTab:true});check(tab,'Large MIDI tab opens '+count);check(!first.contentElement.querySelector('[data-midi-cursor]'),'Inactive editor cursor hidden');
  const original=renderer().querySelector('.vf-stavenote'),svgCount=renderer().querySelectorAll('svg').length,originalBytes=Array.from(new Uint8Array(window.getEditorMIDI())).join();root().focus();window.__midiScoreProfile=[];window.__nvSvgLinePointerProbe=[];
  const samples=[];for(let i=0;i<1000;i++){const t=performance.now();key(i%2?'ArrowLeft':'ArrowRight');samples.push(performance.now()-t);}const stages=window.__midiScoreProfile;window.__midiScoreProfile=null;
  check(!stages.some(s=>['scoreView','parseAndIndexes','layout','mountVisible','format','svgDraw','orderedIndex','intervalIndex'].includes(s.stage)),'Cursor navigation avoids score/index reconstruction '+count);
  check(!window.__nvSvgLinePointerProbe.some(s=>s.label==='toolbar:updateToolbarState:start'),'Cursor navigation avoids toolbar reconstruction '+count);
  check(original.isConnected&&renderer().querySelectorAll('svg').length===svgCount,'Cursor movement retains mounted SVG nodes '+count);
  check(Array.from(new Uint8Array(window.getEditorMIDI())).join()===originalBytes,'Cursor movement creates no MIDI events '+count);
  samples.sort((a,b)=>a-b);performanceResults.push({count,moves:samples.length,synchronousMedianMs:samples[500],synchronousP95Ms:samples[950],totalHandlerMs:samples.reduce((a,b)=>a+b,0),mountedSystems:renderer().querySelectorAll(':scope >div').length,svgCount});
  for(let i=0;i<70;i++)key('ArrowRight');await tick();await tick();await tick();check(cursor()&&+cursor().dataset.rank===70&&parseFloat(cursor().style.top)>132,'Cursor crosses virtualized systems '+count);check(renderer().querySelectorAll('.vf-stavenote').length<250,'Mounted note count remains bounded '+count);
  const logicalTick=cursor().dataset.tick;window.NodevisionMIDITools.insertMidiNote(108,'8');check(notes().length===count+1,'Insertion at scrolled cursor '+count);key('z',true);check(notes().length===count&&cursor()?.dataset.tick===logicalTick,'Scrolled insertion undo restores cursor '+count);key('y',true);check(notes().length===count+1,'Scrolled insertion redo '+count);key('z',true);
  window.__midiScoreProfile=[];window.NodevisionMIDITools.play();await tick();window.NodevisionMIDITools.pause();check(!window.__midiScoreProfile.some(s=>s.stage==='mountVisible'),'Playback highlighting remains independent '+count);window.__midiScoreProfile=null;
  tabs.activatePanelTab(cell,first.tabId);check(cursor()?.dataset.tick===firstCursorTick,'Tab reactivation restores its cursor '+count);check(tabs.closePanelTab(cell,tab.tabId,{force:true}),'Large tab closes '+count);
 }
 const manager=await window.__nvOpenPanelTab(cell,'FileManager','InfoPanel',{});check(manager&&!window.NodevisionMIDITools,'File Manager deactivates MIDI commands');check(!first.contentElement.querySelector('[data-midi-cursor]'),'Non-MIDI tab hides cursor');
 await pause(100);if(document.querySelector('[data-heading="Insert"]'))await heading('Insert');check(!Array.from(document.querySelectorAll('[data-heading="Note"]')).some(el=>el.getClientRects().length),'Non-MIDI toolbar hides MIDI Note menu; mode='+window.NodevisionState.currentMode);
 tabs.activatePanelTab(cell,first.tabId);check(cursor()?.dataset.tick===firstCursorTick,'Reopening MIDI tab restores its cursor');tabs.closePanelTab(cell,manager.tabId,{force:true});
 for(const [file,reason] of [['cursor-odd.mid','exactly'],['cursor-smpte.mid','SMPTE']]){
  const tab=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:file,allowDuplicateTab:true});await insert('Eighth');check(notes().length===0&&root().querySelector('#midi-status').textContent.includes(reason),'Unsupported timing gives clear explanation '+file);
  if(file==='cursor-odd.mid'){await insert('Quarter');check(notes()[0].off.tick===97,'Odd PPQN supports representable duration');}
  tabs.activatePanelTab(cell,first.tabId);tabs.closePanelTab(cell,tab.tabId,{force:true});
 }
 await heading('Run');await heading('Record Melody');check(root().querySelector('#midi-melody-capture button'),'Run recording replacement works');Array.from(root().querySelectorAll('#midi-melody-capture button')).find(b=>b.textContent==='Close').click();
 await heading('Insert');await heading('Rest');check(root().querySelector('#midi-status').textContent.includes('unavailable'),'Unsupported Rest explains timing restriction');
 tabs.closePanelTab(cell,first.tabId,{force:true});check(!window.NodevisionMIDITools,'Closing MIDI clears active command API');
 return {passed:true,checks,performance:performanceResults,limitations:'Chromium headless synchronous cursor handler times; no presentation or FPS claim. Virtual keyboard audio output and physical devices are not certified.'};
})()

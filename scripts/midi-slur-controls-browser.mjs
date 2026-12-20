(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms)), check=(v,m)=>{if(!v)throw Error(m);};
 const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell').classList.contains('hidden');i++)await pause(25);
 const toolbar=await import('/panels/createToolbar.mjs');await toolbar.createToolbar();
 const workspace=await import('/panels/workspace.mjs');
 const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'cursor-empty.mid'}),root=cell.querySelector('#midi-editor-root');
 for(let i=0;i<100&&!document.querySelector('[data-midi-duration-dot]');i++)await pause(25);
 const panel=document.querySelector('.panel-cell[data-id="VirtualMidiKeyboard"]'),host=root.querySelector('#vf-renderer');
 const {parseMidiDocument}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs');
 const {slursForTrack}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiSlurs.mjs');
 const doc=()=>parseMidiDocument(window.getEditorMIDI()), slurs=()=>{const d=doc();return slursForTrack(d,d.tracks[0]);};
 const key=name=>{root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:name,ctrlKey:true,bubbles:true,cancelable:true}));};
 const piano=midi=>{const el=panel.querySelector(`[data-midi="${midi}"]`);el.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1,button:0,bubbles:true}));el.dispatchEvent(new PointerEvent('pointerup',{pointerId:1,button:0,bubbles:true}));};
 panel.querySelector('[data-midi-duration="q"]').click();const dot=panel.querySelector('[data-midi-duration-dot]');dot.click();
 check(dot.getAttribute('aria-pressed')==='true','dot toggles on');piano(60);check(doc().notes[0].off.tick-doc().notes[0].on.tick===144,'dot changes entered duration');
 dot.click();check(dot.getAttribute('aria-pressed')==='false','dot toggles off');piano(64);check(doc().notes.length===2,'two notes inserted');
 host.setPointerCapture=()=>{};
 function select(pitch,ctrl){const head=host.querySelector(`[data-midi-score-pitch="${pitch}"]`);check(head,'score note '+pitch);const r=head.getBoundingClientRect();const event={clientX:r.x+r.width/2,clientY:r.y+r.height/2,pointerId:5,button:0,bubbles:true,ctrlKey:ctrl};host.dispatchEvent(new PointerEvent('pointerdown',event));host.dispatchEvent(new PointerEvent('pointerup',event));}
 select(60,false);select(64,true);check(window.NodevisionState.midiSelectionCount===2,'selected two notes');
 panel.querySelector('[data-midi-slur]').click();check(slurs().length===1,'slur is stored: '+root.querySelector('#midi-status')?.textContent);check(host.querySelector('[data-midi-slur]'),'slur drawn');
 key('z');check(slurs().length===0,'undo slur');key('y');check(slurs().length===1,'redo slur');
 await window.saveMIDIFile('cursor-empty.mid');const reopened=parseMidiDocument(await (await fetch('/Notebook/cursor-empty.mid',{cache:'no-store'})).arrayBuffer());check(slursForTrack(reopened,reopened.tracks[0]).length===1,'slur saved');
 const tabs=await import('/panels/panelTabs.mjs'),first=cell.__nvPanelTabs.activeTabId;
 const second=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:'cursor-empty.mid',allowDuplicateTab:true});check(second.contentElement.querySelector('[data-midi-slur]'),'saved slur rendered in reopened editor');
 tabs.activatePanelTab(cell,first);tabs.closePanelTab(cell,second.tabId,{force:true});
 const back=panel.querySelector('[data-midi-command="backspace"]'),del=panel.querySelector('[data-midi-command="delete"]');
 check(back.nextElementSibling===del&&del===del.parentElement.lastElementChild,'delete actions at far right');
 del.click();check(doc().notes.length===0,'delete immediately removes selected notes');key('z');check(doc().notes.length===2&&slurs().length===1,'undo restores notes and slur');
 back.click();check(doc().notes.length===0,'backspace immediately removes selected notes');key('z');check(doc().notes.length===2&&slurs().length===1,'undo restores backspace');
 return {passed:true,checks:'dot, slur selection, drawing, undo, save/reopen, delete and restoration'};
})()

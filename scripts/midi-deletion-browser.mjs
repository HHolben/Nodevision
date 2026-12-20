(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms)),check=(v,m)=>{if(!v)throw Error(m);};
 const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell').classList.contains('hidden');i++)await pause(25);
 const toolbar=await import('/panels/createToolbar.mjs');await toolbar.createToolbar();
 const workspace=await import('/panels/workspace.mjs'),cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'cursor-empty.mid'}),root=cell.querySelector('#midi-editor-root');
 for(let i=0;i<100&&!document.querySelector('.panel-cell[data-id="VirtualMidiKeyboard"] [data-midi="60"]');i++)await pause(25);
 const panel=document.querySelector('.panel-cell[data-id="VirtualMidiKeyboard"]');
 const piano=pitch=>{const el=panel.querySelector(`[data-midi="${pitch}"]`);el.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1,button:0,bubbles:true}));el.dispatchEvent(new PointerEvent('pointerup',{pointerId:1,button:0,bubbles:true}));};
 [60,62,64].forEach(piano);
 const {parseMidiDocument}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs');
 const doc=()=>parseMidiDocument(window.getEditorMIDI()),pitches=()=>doc().notes.map(n=>[n.on.data[1],n.on.tick]);
 const key=(name,extra={})=>{root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true,...extra}));};
 key('Home');key('Delete');check(pitches().join()==='62,96,64,192','erase keeps later ticks: '+JSON.stringify(pitches()));check(doc().rests.some(r=>r.tick===0&&r.duration==='q'),'explicit rest saved');
 key('z',{ctrlKey:true});check(pitches().length===3,'undo erase');key('Home');key('Delete',{shiftKey:true});
 check(pitches().join()==='62,0,64,96','shift-delete closes time: '+JSON.stringify(pitches())+' '+root.querySelector('#midi-status')?.textContent);
 key('z',{ctrlKey:true});check(pitches().length===3&&pitches()[1][1]===96,'undo ripple');key('y',{ctrlKey:true});check(pitches()[0][1]===0,'redo ripple');
 await window.saveMIDIFile('cursor-empty.mid');const saved=parseMidiDocument(await (await fetch('/Notebook/cursor-empty.mid',{cache:'no-store'})).arrayBuffer());check(saved.notes.length===2&&saved.notes[0].on.tick===0,'ripple save');
 return {passed:true,checks:'erase explicit rest, ripple shortcut, history and save'};
})()

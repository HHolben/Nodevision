(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms)),check=(v,m)=>{if(!v)throw Error(m);};
 const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell').classList.contains('hidden');i++)await pause(25);
 const toolbar=await import('/panels/createToolbar.mjs');await toolbar.createToolbar();
 const workspace=await import('/panels/workspace.mjs'),cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'cursor-empty.mid'}),root=cell.querySelector('#midi-editor-root');
 for(let i=0;i<100&&!document.querySelector('.panel-cell[data-id="VirtualMidiKeyboard"] [data-midi="60"]');i++)await pause(25);
 const panel=document.querySelector('.panel-cell[data-id="VirtualMidiKeyboard"]');
 const insert=pitch=>{const el=panel.querySelector(`[data-midi="${pitch}"]`);el.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1,button:0,bubbles:true}));el.dispatchEvent(new PointerEvent('pointerup',{pointerId:1,button:0,bubbles:true}));};
 for(const pitch of [60,62,64,65])insert(pitch);
 root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true}));insert(72);
 const {parseMidiDocument}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs');
 const doc=()=>parseMidiDocument(window.getEditorMIDI());check(doc().notes.map(n=>n.on.tick).join()==='0,96,192,288,768','fixture contains an empty second measure: '+doc().notes.map(n=>n.on.tick));
 let widget;for(let i=0;i<100;i++){widget=document.querySelector('.nv-cursor-family-widget[data-provider-id="midi-cursor-tools"]');if(widget)break;await pause(25);}check(widget,'contextual tool available');
 widget.querySelector('.nv-cursor-family-menu-button').click();[...widget.querySelectorAll('.nv-cursor-family-option')].find(el=>el.textContent.includes('Musical Range')).click();await pause(30);
 const host=root.querySelector('#vf-renderer');
 window.__nvRangeClipboard={root,host,doc};
 return {passed:true,setup:'measure 1 full, measure 2 empty, measure 3 occupied'};
})()

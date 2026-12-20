(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms)),check=(v,m)=>{if(!v)throw Error(m);};
 const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell').classList.contains('hidden');i++)await pause(25);
 const toolbar=await import('/panels/createToolbar.mjs');await toolbar.createToolbar();
 const workspace=await import('/panels/workspace.mjs'),cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'cursor-multi.mid'}),root=cell.querySelector('#midi-editor-root');
 let widget;for(let i=0;i<150;i++){widget=document.querySelector('.nv-cursor-family-widget[data-provider-id="midi-cursor-tools"]');if(widget)break;await pause(25);}check(widget,'MIDI contextual tool');
 widget.querySelector('.nv-cursor-family-menu-button').click();[...widget.querySelectorAll('.nv-cursor-family-option')].find(el=>el.textContent.includes('Musical Range')).click();await pause(50);
 const host=root.querySelector('#vf-renderer'),a=host.querySelector('[data-midi-score-pitch="60"]').getBoundingClientRect(),b=host.querySelector('[data-midi-score-pitch="74"]').getBoundingClientRect();
 const start={clientX:a.x+a.width/2,clientY:a.y+a.height/2,pointerId:5,button:0,bubbles:true},end={...start,clientX:b.x+b.width/2,clientY:b.y+b.height/2};
 host.dispatchEvent(new PointerEvent('pointerdown',start));host.dispatchEvent(new PointerEvent('pointermove',end));host.dispatchEvent(new PointerEvent('pointerup',end));
 check(host.querySelectorAll('[data-midi-range-overlay]').length===2,'range spans two staffs');
 const clipboard=new DataTransfer();root.dispatchEvent(new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:clipboard}));const text=clipboard.getData('text/plain');check(JSON.parse(text.slice(text.indexOf('\n')+1)).tracks.length===2,'copy includes both tracks');
 const {parseMidiDocument}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs'),doc=()=>parseMidiDocument(window.getEditorMIDI());
 const key=(name,extra={})=>{root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true,...extra}));};
 key('Delete');check(doc().notes.length===2&&doc().rests.length===2,'erased both tracks');key('z',{ctrlKey:true});check(doc().notes.length===4,'undo restores both tracks');
 key('End');root.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:clipboard}));check(doc().notes.length===6,'paste retains two tracks: '+root.querySelector('#midi-status')?.textContent);
 key('z',{ctrlKey:true});check(doc().notes.length===4,'undo multitrack paste');
 key('Delete',{shiftKey:true});check(doc().notes.length===2&&doc().notes.every(n=>n.on.tick===0),'remove time in both selected tracks: '+root.querySelector('#midi-status')?.textContent);
 key('z',{ctrlKey:true});check(doc().notes.length===4&&doc().notes.filter(n=>n.on.tick===96).length===2,'undo multitrack time removal');
 return {passed:true,checks:'drag range across staffs, multitrack erase and clipboard, undo'};
})()

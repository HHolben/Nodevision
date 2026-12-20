(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms)),check=(v,m)=>{if(!v)throw Error(m);};
 const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell').classList.contains('hidden');i++)await pause(25);
 const toolbar=await import('/panels/createToolbar.mjs');await toolbar.createToolbar();
 const workspace=await import('/panels/workspace.mjs'),cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'cursor-empty.mid'}),root=cell.querySelector('#midi-editor-root');
 for(let i=0;i<100&&!document.querySelector('.panel-cell[data-id="VirtualMidiKeyboard"] [data-midi="60"]');i++)await pause(25);
 const panel=document.querySelector('.panel-cell[data-id="VirtualMidiKeyboard"]');
 for(const pitch of [60,62,64]){const el=panel.querySelector(`[data-midi="${pitch}"]`);el.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1,button:0,bubbles:true}));el.dispatchEvent(new PointerEvent('pointerup',{pointerId:1,button:0,bubbles:true}));}
 let widget;for(let i=0;i<100;i++){widget=document.querySelector('.nv-cursor-family-widget[data-provider-id="midi-cursor-tools"]');if(widget)break;await pause(25);}check(widget,'MIDI contextual tool is visible');
 widget.querySelector('.nv-cursor-family-menu-button').click();const option=[...widget.querySelectorAll('.nv-cursor-family-option')].find(el=>el.textContent.includes('Musical Range'));check(option,'range tool exists');option.click();await pause(50);
 check(window.NodevisionMIDITools.getMouseTool()==='midi-range','range tool activated');
 const host=root.querySelector('#vf-renderer'),head=host.querySelector('[data-midi-score-pitch="60"]'),r=head.getBoundingClientRect();
 const event={clientX:r.x+r.width/2,clientY:r.y+r.height/2,pointerId:5,button:0,bubbles:true};host.dispatchEvent(new PointerEvent('pointerdown',event));host.dispatchEvent(new PointerEvent('pointerup',event));
 check(host.querySelector('[data-midi-range-overlay]'),'measure range visibly selected');
 window.NodevisionMIDITools.setMouseTool('midi-compose');window.NodevisionMIDITools.setMouseTool('midi-range');
 const fineStart={...event,shiftKey:true},fineEnd={...fineStart,clientX:fineStart.clientX+7};
 host.dispatchEvent(new PointerEvent('pointerdown',fineStart));host.dispatchEvent(new PointerEvent('pointermove',fineEnd));host.dispatchEvent(new PointerEvent('pointerup',fineEnd));
 const fine=root.querySelector('#midi-status').textContent.match(/Selected ticks (\d+)–(\d+)/);check(fine&&(Number(fine[2])-Number(fine[1]))%24!==0,'shift drag selects individual ticks');
 window.NodevisionMIDITools.setMouseTool('midi-compose');window.NodevisionMIDITools.setMouseTool('midi-range');
 const secondHead=host.querySelector('[data-midi-score-pitch="62"]').getBoundingClientRect(),partial={...event,clientX:secondHead.x+secondHead.width/2};
 host.dispatchEvent(new PointerEvent('pointerdown',event));host.dispatchEvent(new PointerEvent('pointermove',partial));host.dispatchEvent(new PointerEvent('pointerup',partial));
 const {parseMidiDocument}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs'),doc=()=>parseMidiDocument(window.getEditorMIDI());
 const data=new DataTransfer();root.dispatchEvent(new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData:data}));check(data.getData('text/plain').startsWith('Nodevision MIDI range v1'),'range copied');
 const cutData=new DataTransfer();root.dispatchEvent(new ClipboardEvent('cut',{bubbles:true,cancelable:true,clipboardData:cutData}));check(doc().notes.length===2&&doc().rests.length>0,'range cut leaves silence');
 root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}));check(doc().notes.length===3&&host.querySelector('[data-midi-range-overlay]'),'range cut undo restores selection');
 root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true}));
 root.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:data}));check(doc().notes.length===4,'range pasted: '+root.querySelector('#midi-status')?.textContent);
 root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}));check(doc().notes.length===3&&host.querySelector('[data-midi-range-overlay]'),'paste undo restores range');
 const first=host.querySelector('[data-midi-score-pitch="60"]').getBoundingClientRect(),second=host.querySelector('[data-midi-score-pitch="62"]').getBoundingClientRect();
 const source={clientX:first.x+first.width/2,clientY:first.y+first.height/2,pointerId:6,button:0,bubbles:true},destination={...source,clientX:source.clientX+3*(second.x-first.x)};
 host.dispatchEvent(new PointerEvent('pointerdown',source));host.dispatchEvent(new PointerEvent('pointermove',destination));host.dispatchEvent(new PointerEvent('pointerup',destination));
 check(doc().notes.map(n=>n.on.tick).join()==='96,192,288','range drag move: '+doc().notes.map(n=>n.on.tick)+' '+root.querySelector('#midi-status')?.textContent);
 root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}));check(doc().notes.map(n=>n.on.tick).join()==='0,96,192','undo range drag');
 root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',bubbles:true,cancelable:true}));check(doc().notes.length===2&&doc().rests.length>0,'range erased notes into rests');
 root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}));check(doc().notes.length===3,'range erase undo');
 return {passed:true,checks:'contextual tool, measure selection, copy/paste, drag/move, erase and undo'};
})()

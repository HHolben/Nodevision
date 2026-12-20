(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms)),check=(v,m)=>{if(!v)throw Error(m);};
 const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell').classList.contains('hidden');i++)await pause(25);
 const toolbar=await import('/panels/createToolbar.mjs');await toolbar.createToolbar();
 const workspace=await import('/panels/workspace.mjs');const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'cursor-empty.mid'}),root=cell.querySelector('#midi-editor-root');
 for(let i=0;i<100&&!document.querySelector('.panel-cell[data-id="VirtualMidiKeyboard"] [data-midi="60"]');i++)await pause(25);
 const panel=document.querySelector('.panel-cell[data-id="VirtualMidiKeyboard"]'),piano=panel.querySelector('[data-midi="60"]');
 piano.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1,button:0,bubbles:true}));piano.dispatchEvent(new PointerEvent('pointerup',{pointerId:1,button:0,bubbles:true}));
 const {parseMidiDocument}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs');
 const {signatureChanges}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMultiLayout.mjs');
 const doc=()=>parseMidiDocument(window.getEditorMIDI()),meters=()=>signatureChanges(doc()).map(m=>`${m.tick}:${m.numerator}/${m.denominator}`);
 const number=root.querySelector('[data-midi-meter-numerator]'),denominator=root.querySelector('[data-midi-meter-denominator]');
 function set(n,d){number.focus();number.value=String(n);denominator.value=String(d);root.querySelector('[data-midi-meter-set]').click();}
 root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true,cancelable:true}));set(3,4);check(meters().join()==='0:3/4','set 3/4: '+meters());
 const measure=root.querySelector('[data-midi-measure-input]');measure.value='2';root.querySelector('[data-midi-measure-go]').click();set(6,8);
 check(meters().join()==='0:3/4,288:6/8','mixed meter: '+meters()+' '+root.querySelector('#midi-status')?.textContent);
 const key=(name)=>{root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:name,ctrlKey:true,bubbles:true,cancelable:true}));};key('z');check(meters().join()==='0:3/4','undo');key('y');check(meters().length===2,'redo');
 await window.saveMIDIFile('cursor-empty.mid');const saved=parseMidiDocument(await (await fetch('/Notebook/cursor-empty.mid',{cache:'no-store'})).arrayBuffer());check(signatureChanges(saved).length===2&&saved.notes.length===1,'saved meters and note');
 const {renderPublishedScore}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPublishedRenderer.mjs');const viewer=document.createElement('div');document.body.append(viewer);
 const published=renderPublishedScore(viewer,saved,{isVisible:()=>true},700);const notation=viewer.textContent;check(viewer.querySelector('svg')&&notation.includes('3/4')&&notation.includes('6/8')&&published.systems.some(system=>system.measures.some(measure=>measure.start===288)),'published renderer shows mixed meter');viewer.remove();
 const second=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:'cursor-empty.mid',allowDuplicateTab:true});check(second.contentElement.querySelector('svg'),'saved score reopened');
 return {passed:true,checks:'3/4 and 6/8 at measure boundary, history, save and reopening'};
})()

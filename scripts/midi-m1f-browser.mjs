// Nodevision/scripts/midi-m1f-browser.mjs
// This expression checks lyric entry in a disposable authenticated MIDI workspace.
(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms)), checks=[];
 const check=(value,message)=>{if(!value)throw Error(message);checks.push(message);};
 const form=document.querySelector('#login-form');check(Boolean(form),'login available');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell')?.classList.contains('hidden');i++)await pause(50);
 check(!document.querySelector('#app-shell')?.classList.contains('hidden'),'authenticated workspace');
 const workspace=await import('/panels/workspace.mjs');const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'m1c.mid'});
 const root=cell.querySelector('#midi-editor-root');check(Boolean(root),'MIDI editor open');
 check(root.textContent.includes('Winter'),'existing lyric rendered');
 const layerHost=document.createElement('div');document.body.append(layerHost);
 check(Boolean(window.MIDILayersContext),'MIDI Layers available');const detach=window.MIDILayersContext.attachHost(layerHost);
 const checkbox=layerHost.querySelector('[data-midi-lyrics-visibility="0"]');check(Boolean(checkbox),'lyrics visibility control available');
 checkbox.click();check(!root.textContent.includes('Winter'),'hiding lyrics removes text');checkbox.click();check(root.textContent.includes('Winter'),'showing lyrics restores text');detach();layerHost.remove();
 window.NodevisionState.activeActionHandler('midiInsertLyrics');let input=root.querySelector('[data-midi-lyric-editor]');check(Boolean(input),'inline field opened');
 input.value='Bright';input.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true,cancelable:true}));
 input=root.querySelector('[data-midi-lyric-editor]');check(Boolean(input),'lyric advances to next onset');input.value='can';input.dispatchEvent(new KeyboardEvent('keydown',{key:'-',bubbles:true,cancelable:true}));
 input=root.querySelector('[data-midi-lyric-editor]');check(Boolean(input),'hyphen advances');input.value='dles';input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
 check(root.textContent.includes('Bright')&&root.textContent.includes('can-'),'edited lyrics visible');
 const verseHost=document.createElement('div');document.body.append(verseHost);const detachVerses=window.MIDILayersContext.attachHost(verseHost);
 let trackLayer=verseHost.querySelector('[data-midi-layer-track="0"]');const addVerse=[...trackLayer.querySelectorAll('button')].find(b=>b.textContent==='+ Add Verse');check(Boolean(addVerse),'add verse control available');addVerse.click();
 trackLayer=verseHost.querySelector('[data-midi-layer-track="0"]');check(trackLayer.querySelectorAll('input[type=radio]').length===2,'second verse created and selected');
 window.NodevisionState.activeActionHandler('midiInsertLyrics');input=root.querySelector('[data-midi-lyric-editor]');check(Boolean(input),'second verse inline field opened');input.value='Gentle';input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
 check(root.textContent.includes('Bright')&&root.textContent.includes('Gentle'),'two verses render independently');
 window.NodevisionState.activeActionHandler('midiInsertLyrics');input=root.querySelector('[data-midi-lyric-editor]');check(Boolean(input),'melisma lyric field opened');
 const extend=[...root.querySelectorAll('button')].find(button=>button.textContent==='Extend syllable…');check(Boolean(extend),'melisma control available');const oldPrompt=window.prompt;window.prompt=(_message,value)=>value;extend.click();window.prompt=oldPrompt;
 const extensionModule=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMelisma.mjs'), interimParser=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs'),interimLyrics=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiLyrics.mjs');
 const interim=interimParser.parseMidiDocument(window.getEditorMIDI()), interimTrack=interim.tracks[0], interimEvent=interimLyrics.lyricsForTrack(interimTrack).find(item=>item.text==='Gentle');check(Boolean(interimEvent&&extensionModule.melismaForLyric(interimTrack,interimEvent.event)),'melisma saved in MIDI bytes');
 const firstEnd=extensionModule.melismaForLyric(interimTrack,interimEvent.event).end, later=[...new Set(interimTrack.events.filter(event=>(event.data[0]&0xf0)===0x90&&event.data[2]>0).map(event=>event.tick))].filter(value=>value>firstEnd).sort((a,b)=>a-b)[0];
 const changeExtension=answer=>{window.NodevisionState.activeActionHandler('midiInsertLyrics');const control=[...root.querySelectorAll('button')].find(button=>button.textContent==='Extend syllable…');const previousPrompt=window.prompt;window.prompt=()=>answer;control.click();window.prompt=previousPrompt;};
 const extensionEnd=()=>{const parsed=interimParser.parseMidiDocument(window.getEditorMIDI()),t=parsed.tracks[0],item=interimLyrics.lyricsForTrack(t).find(lyric=>lyric.text==='Gentle');return extensionModule.melismaForLyric(t,item.event)?.end ?? null;};
 check(Number.isFinite(later),'later note available for extension');changeExtension(String(later));check(extensionEnd()===later,'melisma endpoint extended');changeExtension(String(firstEnd));check(extensionEnd()===firstEnd,'melisma endpoint shortened');changeExtension('');check(extensionEnd()===null,'melisma removed');
 root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}));check(extensionEnd()===firstEnd,'melisma removal undone');

 trackLayer=verseHost.querySelector('[data-midi-layer-track="0"]');let showSecond=trackLayer.querySelector('[aria-label="Show Verse 2"]');showSecond.click();check(!root.textContent.includes('Gentle'),'individual verse hidden');
 trackLayer=verseHost.querySelector('[data-midi-layer-track="0"]');trackLayer.querySelector('[aria-label="Show Verse 2"]').click();check(root.textContent.includes('Gentle'),'individual verse restored');
 trackLayer=verseHost.querySelector('[data-midi-layer-track="0"]');[...trackLayer.querySelectorAll('button')].find(b=>b.textContent==='+ Add Verse').click();
 window.NodevisionState.activeActionHandler('midiInsertLyrics');input=root.querySelector('[data-midi-lyric-editor]');input.value='Third';input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));check(root.textContent.includes('Third'),'third verse edited');
 trackLayer=verseHost.querySelector('[data-midi-layer-track="0"]');const oldConfirm=window.confirm;window.confirm=()=>true;trackLayer.querySelector('[aria-label="Delete Verse 3"]').click();window.confirm=oldConfirm;check(!root.textContent.includes('Third'),'verse deletion removes its text');
 root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}));check(root.textContent.includes('Third'),'undo restores deleted verse');

 const mode=root.querySelector('[aria-label="Include lyrics in note editing"]');check(Boolean(mode),'combined editing mode visible');mode.value='all';mode.dispatchEvent(new Event('change',{bubbles:true}));
 const renderer=cell.querySelector('#vf-renderer');renderer.setPointerCapture=()=>{};
 const firstHead=[...renderer.querySelectorAll('.vf-notehead')].find(el=>{const b=el.getBoundingClientRect(),r=renderer.getBoundingClientRect();return b.x>r.x+105&&b.x<r.x+145;});check(Boolean(firstHead),'combined editing first note available');
 const rect=firstHead.getBoundingClientRect(), pt={bubbles:true,cancelable:true,clientX:rect.x+rect.width/2,clientY:rect.y+rect.height/2,pointerId:1};
 renderer.dispatchEvent(new PointerEvent('pointerdown',pt));renderer.dispatchEvent(new PointerEvent('pointerup',pt));
 const beforeMove=interimParser.parseMidiDocument(window.getEditorMIDI()), beforeOnset=interimLyrics.lyricsForTrack(beforeMove.tracks[0]).filter(item=>item.tick===0).map(item=>item.text);
 renderer.dispatchEvent(new PointerEvent('pointerdown',pt));renderer.dispatchEvent(new PointerEvent('pointermove',{...pt,clientX:pt.clientX+24}));renderer.dispatchEvent(new PointerEvent('pointerup',{...pt,clientX:pt.clientX+24}));
 const moved=interimParser.parseMidiDocument(window.getEditorMIDI());check(beforeOnset.length>0 && beforeOnset.every(text=>interimLyrics.lyricsForTrack(moved.tracks[0]).some(item=>item.text===text&&item.tick===24)),'combined drag moves onset lyrics');
 root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}));
 check(beforeOnset.every(text=>interimLyrics.lyricsForTrack(interimParser.parseMidiDocument(window.getEditorMIDI()).tracks[0]).some(item=>item.text===text&&item.tick===0)),'combined drag undo restores lyrics');
 const headAgain=[...renderer.querySelectorAll('.vf-notehead')].find(el=>{const b=el.getBoundingClientRect(),r=renderer.getBoundingClientRect();return b.x>r.x+105&&b.x<r.x+145;});const rr=headAgain.getBoundingClientRect(),again={...pt,clientX:rr.x+rr.width/2,clientY:rr.y+rr.height/2};renderer.dispatchEvent(new PointerEvent('pointerdown',again));renderer.dispatchEvent(new PointerEvent('pointerup',again));
 const clipboardData=new DataTransfer();root.dispatchEvent(new ClipboardEvent('copy',{bubbles:true,cancelable:true,clipboardData}));
 const copied=clipboardData.getData('text/plain');check(copied.startsWith('Nodevision MIDI passage v3\n'),'combined copy uses production clipboard');
 check(JSON.parse(copied.slice(copied.indexOf('\n')+1)).lyrics.length>0,'combined copy contains associated lyric');
 root.focus();const key=k=>root.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));key('Home');
 for(let i=0;i<60 && Number(renderer.querySelector('[data-midi-cursor]')?.dataset.tick)!==1920;i++){key('ArrowRight');await new Promise(requestAnimationFrame);}
 check(Number(renderer.querySelector('[data-midi-cursor]')?.dataset.tick)===1920,`caret reaches empty passage (tick ${renderer.querySelector('[data-midi-cursor]')?.dataset.tick})`);
 const beforePaste=interimParser.parseMidiDocument(window.getEditorMIDI());root.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}));
 let afterPaste=interimParser.parseMidiDocument(window.getEditorMIDI());check(afterPaste.notes.length>beforePaste.notes.length,'combined paste inserts notes');
 check(interimLyrics.lyricsForTrack(afterPaste.tracks[0]).some(item=>item.tick===1920),'combined paste inserts lyrics');
 root.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}));afterPaste=interimParser.parseMidiDocument(window.getEditorMIDI());check(!interimLyrics.lyricsForTrack(afterPaste.tracks[0]).some(item=>item.tick===1920),'combined paste undo removes lyrics');
 root.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',ctrlKey:true,bubbles:true,cancelable:true}));await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
 const cutHead=[...renderer.querySelectorAll('.vf-notehead')].find(el=>{const b=el.getBoundingClientRect(),r=renderer.getBoundingClientRect();return b.x>r.x+105&&b.x<r.x+145;});const cr=cutHead.getBoundingClientRect(),cp={...pt,clientX:cr.x+cr.width/2,clientY:cr.y+cr.height/2};renderer.dispatchEvent(new PointerEvent('pointerdown',cp));renderer.dispatchEvent(new PointerEvent('pointerup',cp));
 const cutData=new DataTransfer();root.dispatchEvent(new ClipboardEvent('cut',{bubbles:true,cancelable:true,clipboardData:cutData}));const cutDoc=interimParser.parseMidiDocument(window.getEditorMIDI());check(!interimLyrics.lyricsForTrack(cutDoc.tracks[0]).some(item=>beforeOnset.includes(item.text)&&item.tick===0),'combined cut removes associated lyrics');
 root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}));check(beforeOnset.every(text=>interimLyrics.lyricsForTrack(interimParser.parseMidiDocument(window.getEditorMIDI()).tracks[0]).some(item=>item.text===text&&item.tick===0)),'combined cut undo restores lyrics');

 detachVerses();verseHost.remove();
 const bytes=new Uint8Array(window.getEditorMIDI()), parser=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs'), lyrics=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiLyrics.mjs');
 check(lyrics.lyricsForTrack(parser.parseMidiDocument(bytes.buffer).tracks[0]).some(item=>item.text==='Bright'),'serialized FF05 lyric');
 await window.saveMIDIFile('m1c.mid');const saved=new Uint8Array(await fetch('/Notebook/m1c.mid?m1c').then(r=>r.arrayBuffer()));
 check(lyrics.lyricsForTrack(parser.parseMidiDocument(saved.buffer).tracks[0]).some(item=>item.text==='Bright'),'saved file contains lyric');
 check(lyrics.lyricsForTrack(parser.parseMidiDocument(saved.buffer).tracks[0]).some(item=>item.text==='Gentle' && item.verseId!=='1'),'saved file contains second verse');
 const savedDoc=parser.parseMidiDocument(saved.buffer), savedLyric=lyrics.lyricsForTrack(savedDoc.tracks[0]).find(item=>item.text==='Gentle');check(Boolean(extensionModule.melismaForLyric(savedDoc.tracks[0],savedLyric.event)),'saved MIDI retains lyric extension');
 const updater=await import('/PanelInstances/EditorPanels/GraphicalEditorParts/UpdateGraphicalEditor.mjs');
 const host=cell.querySelector('[data-nv-graphical-editor-root]');check(Boolean(host),'graphical editor host available');
 await updater.updateGraphicalEditor('m1c.mid',{force:true,host});
 check(cell.querySelector('#midi-editor-root')?.textContent.includes('Bright'),'reopened score renders saved lyric');
 check(cell.querySelector('#midi-editor-root')?.textContent.includes('Gentle'),'reopened score renders second verse');

 const finalRoot=cell.querySelector('#midi-editor-root'), finalRenderer=cell.querySelector('#vf-renderer');finalRoot.focus();
 const press=key=>finalRoot.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));press('Home');
 for(let i=0;i<80&&Number(finalRenderer.querySelector('[data-midi-cursor]')?.dataset.tick)!==1920;i++){press('ArrowRight');await new Promise(requestAnimationFrame);}
 check(Number(finalRenderer.querySelector('[data-midi-cursor]')?.dataset.tick)===1920,'composition caret reaches empty phrase');
 for(let i=0;i<3;i++)window.NodevisionState.activeActionHandler('midiInsertEighth');
 let phrase=parser.parseMidiDocument(window.getEditorMIDI());const newNotes=phrase.notes.filter(note=>note.track===phrase.tracks[0]&&note.on.tick>=1920&&note.on.tick<2064);
 check(JSON.stringify(newNotes.map(note=>[note.on.tick,note.off.tick]))===JSON.stringify([[1920,1968],[1968,2016],[2016,2064]]),'three sequential eighth notes entered at intended ticks');
 const keyboardHeader=[...document.querySelectorAll('strong')].find(item=>item.textContent==='MIDI Keyboard').parentElement, durationSelect=keyboardHeader.querySelector('select');check(durationSelect.value==='8','keyboard duration reflects eighth-note entry');durationSelect.value='q';durationSelect.dispatchEvent(new Event('change',{bubbles:true}));
 window.NodevisionState.activeActionHandler('midiInsertRest');check(Number(finalRenderer.querySelector('[data-midi-cursor]')?.dataset.tick)===2160,'rest uses selected keyboard quarter duration');
 check(phrase.tracks[0].endEvent.tick===3456,`twelve 3/4 measures preserve trailing silence (end tick ${phrase.tracks[0].endEvent.tick})`);
 await window.saveMIDIFile('m1c.mid');const finalSaved=parser.parseMidiDocument(await fetch('/Notebook/m1c.mid?m1f').then(r=>r.arrayBuffer()));
 check(finalSaved.notes.filter(note=>note.track===finalSaved.tracks[0]&&note.on.tick>=1920&&note.on.tick<2064).length===3,'sequential phrase saved');
 await updater.updateGraphicalEditor('m1c.mid',{force:true,host});check(Boolean(cell.querySelector('#midi-editor-root')),'composition reopened after sequential editing');
 return {checks};
})()

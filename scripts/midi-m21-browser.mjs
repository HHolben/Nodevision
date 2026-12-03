// Nodevision/scripts/midi-m21-browser.mjs
// This expression checks composition and notation in a disposable authenticated MIDI workspace using the production editor and viewer.
(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms)), checks=[];
 const check=(value,message)=>{if(!value)throw Error(message);checks.push(message);};
 const form=document.querySelector('#login-form');check(Boolean(form),'login available');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell')?.classList.contains('hidden');i++)await pause(50);
 check(!document.querySelector('#app-shell')?.classList.contains('hidden'),'authenticated workspace');
 const workspace=await import('/panels/workspace.mjs');const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'m1c.mid'});
 const root=cell.querySelector('#midi-editor-root');check(Boolean(root),'MIDI editor open');
 if(!window.__nvM22TestContinuous && root.querySelector('[data-midi-score-layout]')?.value==='systems')window.__nvM22TestWrapped=true;
 const ensureWrapped=()=>{const current=cell.querySelector('#midi-editor-root'),layout=current.querySelector('[data-midi-score-layout]');if(window.__nvM22TestContinuous){layout.value='timeline';layout.dispatchEvent(new Event('change',{bubbles:true}));}else if(window.__nvM22TestWrapped){layout.value='systems';layout.dispatchEvent(new Event('change',{bubbles:true}));check(Boolean(current.querySelector('[data-midi-system]')),'wrapped multitrack layout selected');}};
 ensureWrapped();
 check(root.textContent.includes('Winter'),'existing lyric rendered');
 const measureInput=root.querySelector('[data-midi-measure-input]'),measureGo=root.querySelector('[data-midi-measure-go]');
 check(Boolean(measureInput&&measureGo),'direct measure navigation available');measureInput.value='3';measureGo.click();
 check(Number(root.querySelector('[data-midi-cursor]')?.dataset.tick)===576,'measure navigation places caret at meter-aware tick');
 root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',ctrlKey:true,bubbles:true,cancelable:true}));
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
 for(let i=0;i<60 && Number(renderer.querySelector('[data-midi-cursor]')?.dataset.tick)!==1920;i++){key('ArrowRight');if(window.__nvM22TestWrapped)await pause(20);}
 check(Number(renderer.querySelector('[data-midi-cursor]')?.dataset.tick)===1920,'caret reaches empty passage');
 const beforePaste=interimParser.parseMidiDocument(window.getEditorMIDI());root.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData}));
 let afterPaste=interimParser.parseMidiDocument(window.getEditorMIDI());check(afterPaste.notes.length>beforePaste.notes.length,'combined paste inserts notes');
 check(interimLyrics.lyricsForTrack(afterPaste.tracks[0]).some(item=>item.tick===1920),'combined paste inserts lyrics');
 root.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}));afterPaste=interimParser.parseMidiDocument(window.getEditorMIDI());check(!interimLyrics.lyricsForTrack(afterPaste.tracks[0]).some(item=>item.tick===1920),'combined paste undo removes lyrics');
 if(window.__nvM22TestWrapped){root.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',ctrlKey:true,bubbles:true,cancelable:true}));await pause(80);}
 const cutHead=[...renderer.querySelectorAll('.vf-notehead')].find(el=>{const b=el.getBoundingClientRect(),r=renderer.getBoundingClientRect();return b.x>r.x+105&&b.x<r.x+145;});const cr=cutHead.getBoundingClientRect(),cp={...pt,clientX:cr.x+cr.width/2,clientY:cr.y+cr.height/2};renderer.dispatchEvent(new PointerEvent('pointerdown',cp));renderer.dispatchEvent(new PointerEvent('pointerup',cp));
 const cutData=new DataTransfer();root.dispatchEvent(new ClipboardEvent('cut',{bubbles:true,cancelable:true,clipboardData:cutData}));const cutDoc=interimParser.parseMidiDocument(window.getEditorMIDI());check(!interimLyrics.lyricsForTrack(cutDoc.tracks[0]).some(item=>beforeOnset.includes(item.text)&&item.tick===0),'combined cut removes associated lyrics');
 root.focus();root.dispatchEvent(new KeyboardEvent('keydown',{key:'z',ctrlKey:true,bubbles:true,cancelable:true}));check(beforeOnset.every(text=>interimLyrics.lyricsForTrack(interimParser.parseMidiDocument(window.getEditorMIDI()).tracks[0]).some(item=>item.text===text&&item.tick===0)),'combined cut undo restores lyrics');

 detachVerses();verseHost.remove();
 const bytes=new Uint8Array(window.getEditorMIDI()), parser=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs'), lyrics=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiLyrics.mjs');
 check(lyrics.lyricsForTrack(parser.parseMidiDocument(bytes.buffer).tracks[0]).some(item=>item.text==='Bright'),'serialized FF05 lyric');
 // Exercise the normal dispatcher and switch guard with a failed save followed by a real retry.
 const actualFetch=window.fetch, actualAlert=window.alert, notices=[];
 window.alert=message=>notices.push(message);
 window.fetch=(url,options)=>String(url)==='/api/save' ? Promise.resolve(Response.json({error:'simulated worker outage',code:'PERSISTENCE_ISOLATION_UNAVAILABLE'},{status:503})) : actualFetch(url,options);
 const unsavedBefore=new Uint8Array(window.getEditorMIDI());
 check(await window.saveFile({path:'m1c.mid',graphicalEditor:true})===false,'failed toolbar save reports failure');
 check(window.NodevisionState.fileIsDirty && notices.some(message=>message.includes('retry')),'failed save keeps dirty state and explains retry');
 check(JSON.stringify([...new Uint8Array(window.getEditorMIDI())])===JSON.stringify([...unsavedBefore]),'failed save preserves in-memory MIDI bytes');
 let failedSwitch=false;window.__nvGuardEditorSwitch('m1c.mid',()=>{failedSwitch=true;});
 const failedGuard=document.querySelector('dialog[data-instance-name="UnsavedPrompt"][open]');
 check(Boolean(failedGuard),'switch guard opens for failed-save retry');
 [...failedGuard.querySelectorAll('button')].find(button=>button.textContent==='Save').click();
 for(let i=0;i<100&&!failedGuard.querySelector('[role="alert"]')?.textContent;i++)await pause(20);
 check(!failedSwitch && window.NodevisionState.fileIsDirty && /save service is unavailable/.test(failedGuard.querySelector('[role="alert"]').textContent),'failed switch save retains editor and displays error');
 [...failedGuard.querySelectorAll('button')].find(button=>button.textContent==='Cancel').click();
 window.fetch=actualFetch;window.alert=actualAlert;
 let accepted=false;window.__nvGuardEditorSwitch('m1c.mid',()=>{accepted=true;});
 const guard=document.querySelector('dialog[data-instance-name="UnsavedPrompt"][open]');
 check(Boolean(guard),'dirty MIDI switch guard opens');
 [...guard.querySelectorAll('button')].find(button=>button.textContent==='Save').click();
 for(let i=0;i<200&&!accepted;i++)await pause(50);
 check(accepted,'switch guard saves successfully through production endpoint');
 const saved=new Uint8Array(await fetch('/Notebook/m1c.mid?m1c').then(r=>r.arrayBuffer()));
 const conflict=await fetch('/api/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:'m1c.mid',content:btoa(String.fromCharCode(...saved)),encoding:'base64',expectedSha256:'0'.repeat(64)})});
 check(conflict.status===409 && (await conflict.json()).code==='REVISION_CONFLICT','production endpoint rejects a stale document revision');
 const denied=await fetch('/api/save',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:'m1c.mid',content:'blocked',expectedSha256:null})});
 check(!denied.ok,'unauthenticated document write is denied');
 check(lyrics.lyricsForTrack(parser.parseMidiDocument(saved.buffer).tracks[0]).some(item=>item.text==='Bright'),'saved file contains lyric');
 check(lyrics.lyricsForTrack(parser.parseMidiDocument(saved.buffer).tracks[0]).some(item=>item.text==='Gentle' && item.verseId!=='1'),'saved file contains second verse');
 const savedDoc=parser.parseMidiDocument(saved.buffer), savedLyric=lyrics.lyricsForTrack(savedDoc.tracks[0]).find(item=>item.text==='Gentle');check(Boolean(extensionModule.melismaForLyric(savedDoc.tracks[0],savedLyric.event)),'saved MIDI retains lyric extension');
 const updater=await import('/PanelInstances/EditorPanels/GraphicalEditorParts/UpdateGraphicalEditor.mjs');
 const host=cell.querySelector('[data-nv-graphical-editor-root]');check(Boolean(host),'graphical editor host available');
 await updater.updateGraphicalEditor('m1c.mid',{force:true,host});
 ensureWrapped();
 check(cell.querySelector('#midi-editor-root')?.textContent.includes('Bright'),'reopened score renders saved lyric');
 check(cell.querySelector('#midi-editor-root')?.textContent.includes('Gentle'),'reopened score renders second verse');

 const finalRoot=cell.querySelector('#midi-editor-root'), finalRenderer=cell.querySelector('#vf-renderer');finalRoot.focus();
 const press=key=>finalRoot.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));press('Home');
 for(let i=0;i<80&&Number(finalRenderer.querySelector('[data-midi-cursor]')?.dataset.tick)!==1920;i++){press('ArrowRight');if(window.__nvM22TestWrapped)await pause(20);}
 check(Number(finalRenderer.querySelector('[data-midi-cursor]')?.dataset.tick)===1920,'composition caret reaches empty phrase');
 for(let i=0;i<3;i++)window.NodevisionState.activeActionHandler('midiInsertEighth');
 let phrase=parser.parseMidiDocument(window.getEditorMIDI());const newNotes=phrase.notes.filter(note=>note.track===phrase.tracks[0]&&note.on.tick>=1920&&note.on.tick<2064);
 check(JSON.stringify(newNotes.map(note=>[note.on.tick,note.off.tick]))===JSON.stringify([[1920,1968],[1968,2016],[2016,2064]]),'three sequential eighth notes entered at intended ticks');
 const keyboardHeader=[...document.querySelectorAll('strong')].find(item=>item.textContent==='MIDI Keyboard').parentElement, durationSelect=keyboardHeader.querySelector('select');check(durationSelect.value==='8','keyboard duration reflects eighth-note entry');durationSelect.value='q';durationSelect.dispatchEvent(new Event('change',{bubbles:true}));
 window.NodevisionState.activeActionHandler('midiInsertRest');check(Number(finalRenderer.querySelector('[data-midi-cursor]')?.dataset.tick)===2160,'rest uses selected keyboard quarter duration');
 check(phrase.tracks[0].endEvent.tick===3600 && phrase.tracks[1].endEvent.tick===3456,'inserted notes shift active-track end while retaining other track');
 finalRoot.focus();finalRoot.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true}));
 for(let i=0;i<200&&window.NodevisionState.fileIsDirty;i++)await pause(50);
 check(!window.NodevisionState.fileIsDirty,'Ctrl+S saves sequential edits');const finalSaved=parser.parseMidiDocument(await fetch('/Notebook/m1c.mid?m1f').then(r=>r.arrayBuffer()));
 check(finalSaved.notes.filter(note=>note.track===finalSaved.tracks[0]&&note.on.tick>=1920&&note.on.tick<2064).length===3,'sequential phrase saved');
 await updater.updateGraphicalEditor('m1c.mid',{force:true,host});ensureWrapped();check(Boolean(cell.querySelector('#midi-editor-root')),'composition reopened after sequential editing');
 const liveRoot=cell.querySelector('#midi-editor-root'), area=cell.querySelector('#midi-editing-area'), liveRenderer=cell.querySelector('#vf-renderer');
 const command=(key,extra={})=>{liveRoot.focus();liveRoot.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...extra}));};
 const header=[...document.querySelectorAll('strong')].find(item=>item.textContent==='MIDI Keyboard').parentElement;
 const selector=header.querySelector('select'), restButton=header.querySelector('[data-midi-command="rest"]');
 check(Boolean(restButton),'production keyboard Rest button is present');
 command('End',{ctrlKey:true});
 const restValues=['w','h','q','8','16','qd','8d','16d','hd','wd'], rests=[];
 for(const value of restValues) {
  const before=parser.parseMidiDocument(window.getEditorMIDI()),tick=before.tracks[0].endEvent.tick;
  selector.value=value;selector.dispatchEvent(new Event('change',{bubbles:true}));restButton.click();
  const after=parser.parseMidiDocument(window.getEditorMIDI()), rest=after.rests.find(item=>!item.deleted && item.track.index===0 && item.tick===tick);
  check(rest?.duration===value,`keyboard authored ${value} rest`);rests.push({tick,duration:value});
 }
 async function reveal(type,tick) {
  const observed=[];
  if(window.__nvM22TestWrapped){
   const doc=parser.parseMidiDocument(window.getEditorMIDI()), systems=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiInteractiveSystems.mjs');
   const layout=systems.createInteractiveSystems(doc,{isVisible:()=>true},doc.tracks[0],Math.max(360,area.clientWidth-24));
   const row=layout.systemForTick(tick);if(row>=0){area.scrollTop=liveRenderer.offsetTop+layout.systems[row].top;area.dispatchEvent(new Event('scroll'));await pause(100);}
   const found=liveRenderer.querySelector(`[data-midi-${type}-track="0"][data-midi-${type}-tick="${tick}"]`);
   if(found)return found;
   throw Error(`Could not find ${type} at ${tick} in wrapped production score`);
  }
  for(let x=0;x<=area.scrollWidth;x+=450) {
   area.scrollLeft=x;area.dispatchEvent(new Event('scroll'));await pause(60);
   const element=liveRenderer.querySelector(`[data-midi-${type}-track="0"][data-midi-${type}-tick="${tick}"]`);
   if(element) return element;
   observed.push({requested:x,actual:area.scrollLeft,width:area.scrollWidth,ticks:[...liveRenderer.querySelectorAll(`[data-midi-${type}-track="0"]`)].slice(0,40).map(node=>node.dataset[`midi${type[0].toUpperCase()+type.slice(1)}Tick`])});
  }
  throw Error(`Could not find ${type} at ${tick} in production score: ${JSON.stringify(observed)}`);
 }
 function clickEvent(element,modifiers={}) {
  const target=window.__nvM22TestWrapped ? element.querySelector?.('.vf-notehead path') || element.querySelector?.('path') || element : element.querySelector?.('.vf-notehead') || element, box=target.getBoundingClientRect();
  const point={bubbles:true,cancelable:true,clientX:box.x+box.width/2,clientY:box.y+box.height/2,pointerId:1,...modifiers};
  liveRenderer.dispatchEvent(new PointerEvent('pointerdown',point));liveRenderer.dispatchEvent(new PointerEvent('pointerup',point));
 }
 let firstRest=await reveal('rest',rests[0].tick);clickEvent(firstRest);
 check(selector.value==='w','clicking an authored rest synchronizes its duration');
 let shiftRest=await reveal('rest',rests[1].tick);clickEvent(shiftRest,{shiftKey:true});
 selector.value='16';selector.dispatchEvent(new Event('change',{bubbles:true}));
 let shiftEdited=parser.parseMidiDocument(window.getEditorMIDI());
 check(rests.slice(0,2).every(item=>shiftEdited.rests.some(rest=>rest.tick===item.tick && rest.duration==='16')),'shift selection edits adjacent authored rests');
 command('z',{ctrlKey:true});
 firstRest=await reveal('rest',rests[0].tick);clickEvent(firstRest);
 let secondRest=await reveal('rest',rests[1].tick);clickEvent(secondRest,{ctrlKey:true});
 check(selector.value==='','mixed rest durations show mixed state');
 selector.value='16';selector.dispatchEvent(new Event('change',{bubbles:true}));
 let edited=parser.parseMidiDocument(window.getEditorMIDI());
 check(rests.slice(0,2).every(item=>edited.rests.some(rest=>rest.tick===item.tick && rest.duration==='16')),'multiple selected rests change together');
 command('z',{ctrlKey:true}); edited=parser.parseMidiDocument(window.getEditorMIDI());
 check(rests.slice(0,2).every(item=>edited.rests.some(rest=>rest.tick===item.tick && rest.duration===item.duration)),'undo restores both selected rests');
 command('y',{ctrlKey:true});command('z',{ctrlKey:true});
 const inferredModule=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiInferredRests.mjs');
 const beforeInferred=parser.parseMidiDocument(window.getEditorMIDI());
 const inferred=inferredModule.orderedMusicalEvents(beforeInferred,beforeInferred.tracks[0]).find(item=>item.rest?.inferred && item.rest.ticks>=48 && item.rest.duration!=='16');
 check(Boolean(inferred),'an inferred rest is available for editing');
 clickEvent(await reveal('rest',inferred.tick));selector.value='16';selector.dispatchEvent(new Event('change',{bubbles:true}));
 let inferredEdited=parser.parseMidiDocument(window.getEditorMIDI());
 check(inferredEdited.rests.some(rest=>rest.track.index===0 && rest.tick===inferred.tick && rest.duration==='16'),'inferred rest selection materializes an authored rest');
 command('z',{ctrlKey:true});inferredEdited=parser.parseMidiDocument(window.getEditorMIDI());
 check(!inferredEdited.rests.some(rest=>rest.track.index===0 && rest.tick===inferred.tick),'inferred rest materialization undo restores silence');
 let note=await reveal('note',2016);clickEvent(note);
 let phraseRest=await reveal('rest',2064);clickEvent(phraseRest,{ctrlKey:true});
 selector.value='16';selector.dispatchEvent(new Event('change',{bubbles:true}));
 edited=parser.parseMidiDocument(window.getEditorMIDI());
 check(edited.notes.some(item=>item.track.index===0 && item.on.tick===2016 && item.off.tick===2040) && edited.rests.some(item=>item.tick===2064 && item.duration==='16'),'mixed note and rest duration edit');
 command('z',{ctrlKey:true});
 edited=parser.parseMidiDocument(window.getEditorMIDI());check(edited.notes.some(item=>item.track.index===0 && item.on.tick===2016 && item.off.tick===2064) && edited.rests.some(item=>item.tick===2064 && item.duration==='q'),'mixed edit undo restores both');
 const firstNote=await reveal('note',1920), secondNote=await reveal('note',1968);
 const headA=(window.__nvM22TestWrapped ? firstNote.querySelector('.vf-notehead path') || firstNote.querySelector('path') || firstNote : firstNote.querySelector('.vf-notehead') || firstNote).getBoundingClientRect(), headB=(window.__nvM22TestWrapped ? secondNote.querySelector('.vf-notehead path') || secondNote.querySelector('path') || secondNote : secondNote.querySelector('.vf-notehead') || secondNote).getBoundingClientRect();
 const staff=(window.__nvM22TestWrapped ? firstNote.closest('[data-midi-system]') : liveRenderer).querySelector('[data-midi-staff-track="0"] .vf-stave')?.getBoundingClientRect();
 check(Boolean(staff),'active staff geometry is available');
 const point={bubbles:true,cancelable:true,clientX:(headA.right+headB.left)/2,clientY:staff.y+staff.height/2,pointerId:1};
 liveRenderer.dispatchEvent(new PointerEvent('pointerdown',point));liveRenderer.dispatchEvent(new PointerEvent('pointerup',point));
 check(Number(liveRenderer.querySelector('[data-midi-cursor]')?.dataset.tick)===1968,'click between adjacent notes places caret at boundary');
 selector.value='16';selector.dispatchEvent(new Event('change',{bubbles:true}));
 const piano=document.querySelector('[data-midi="64"]');check(Boolean(piano),'keyboard piano key is available');
 // Synthetic pointer IDs are not registered with Chromium's pointer capture system.
 const capture=piano.setPointerCapture;piano.setPointerCapture=()=>{};
 piano.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerId:7}));piano.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:7}));
 piano.setPointerCapture=capture;
 edited=parser.parseMidiDocument(window.getEditorMIDI());
 check(edited.notes.some(item=>item.track.index===0 && item.on.tick===1968 && item.on.data[1]===64) && edited.notes.some(item=>item.track.index===0 && item.on.tick===1992),'piano insertion shifts subsequent note');
 command('z',{ctrlKey:true});edited=parser.parseMidiDocument(window.getEditorMIDI());check(!edited.notes.some(item=>item.track.index===0 && item.on.tick===1968 && item.on.data[1]===64),'note insertion undo');
 command('y',{ctrlKey:true});command('z',{ctrlKey:true});
 const fileButton=document.querySelector('#global-toolbar [data-heading="File"] > button');
 check(Boolean(fileButton),'File toolbar menu is available');fileButton.click();
 const saveButton=document.querySelector('[data-heading="Save File"] > button');
 check(Boolean(saveButton) && !saveButton.disabled,'Save File toolbar command is available');saveButton.click();
 for(let i=0;i<200&&window.NodevisionState.fileIsDirty;i++)await pause(50);
 check(!window.NodevisionState.fileIsDirty,'Save File toolbar command saves authored rests');
 const persisted=parser.parseMidiDocument(await fetch('/Notebook/m1c.mid?m21-final').then(response=>response.arrayBuffer()));
 check(rests.every(item=>persisted.rests.some(rest=>rest.track.index===0 && rest.tick===item.tick && rest.duration===item.duration)),'all authored rest boundaries survive save');
 await updater.updateGraphicalEditor('m1c.mid',{force:true,host});
 check(parser.parseMidiDocument(window.getEditorMIDI()).rests.length>=rests.length,'authored rests survive close and reopen');
 await window.saveMIDIFile('m1c-copy.midi',{notify:false});
 const copy=await fetch('/Notebook/m1c-copy.midi').then(response=>response.arrayBuffer());
 check(JSON.stringify([...new Uint8Array(copy)])===JSON.stringify([...new Uint8Array(window.getEditorMIDI())]),'native MIDI save to a new .midi path preserves the document');
 await updater.updateGraphicalEditor('m1c-copy.midi',{force:true,host});
 check(parser.parseMidiDocument(window.getEditorMIDI()).rests.length>=rests.length,'.midi copy opens with authored rests');
 const csvCreated=await fetch('/api/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:'acceptance.csv',content:'name,value\nfirst,1\n',expectedSha256:null})});
 check(csvCreated.ok,'authenticated CSV fixture created through production save');
 await updater.updateGraphicalEditor('acceptance.csv',{force:true,host});
 check(Boolean(window.__nvCsvEditor),'CSV graphical editor opens');
 window.__nvCsvEditor.setRows([['name','value'],['edited','42']]);
 check(await window.saveFile({path:'acceptance.csv',graphicalEditor:true}),'CSV graphical editor saves through the dispatcher');
 const csv=await fetch('/Notebook/acceptance.csv?reopen').then(response=>response.text());
 check(csv.includes('edited,42'),'CSV edited data persists through shared worker');
 await updater.updateGraphicalEditor('m1c.mid',{force:true,host});
 return {checks,finalEnd:persisted.tracks[0].endEvent.tick};
})()

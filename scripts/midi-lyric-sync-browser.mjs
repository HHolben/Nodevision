(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms)),frame=()=>new Promise(requestAnimationFrame),checks=[];
 const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell').classList.contains('hidden');i++)await pause(25);
 const toolbar=await import('/panels/createToolbar.mjs');await toolbar.createToolbar();
 const workspace=await import('/panels/workspace.mjs'),cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'cursor-sync.mid'}),root=cell.querySelector('#midi-editor-root'),host=root.querySelector('#vf-renderer');
 for(let i=0;i<150&&!host.querySelector('[data-midi-rest-id]');i++)await pause(25);
 const {parseMidiDocument}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs'),{lyricsForTrack}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiLyrics.mjs'),{melismaForLyric}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMelisma.mjs');
 const {mergeControlsRows}=await import('/Controls/ControlsMetadata.mjs'),mapping=mergeControlsRows();
 const doc=()=>parseMidiDocument(window.getEditorMIDI()),notes=d=>d.notes.filter(n=>n.track===d.tracks[0]).map(n=>[n.on.data[1],n.on.tick,n.off.tick]),lyrics=d=>lyricsForTrack(d.tracks[0]).map(l=>[l.tick,l.verseId,l.text]),rests=d=>d.rests.filter(r=>r.track===d.tracks[0]&&!r.deleted).map(r=>[r.tick,r.ticks]);
 const check=(value,message)=>{if(!value)throw Error(message+'; status='+root.querySelector('#midi-status')?.textContent+' selection='+window.NodevisionState.midiSelectionCount);checks.push(message);};
 check(mapping.find(r=>r.id==='midi.note.up')?.shortcuts.includes('ArrowUp')&&mapping.find(r=>r.id==='midi.note.down')?.shortcuts.includes('ArrowDown'),'staff shortcuts appear in Control Mappings');
 const key=(name,extra={})=>{root.focus();const e=new KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true,...extra});root.dispatchEvent(e);return e.defaultPrevented;};
 const pick=(selector,ctrl=false)=>{const glyph=host.querySelector(selector);check(glyph,'glyph available '+selector);glyph.scrollIntoView({block:'nearest',inline:'nearest'});const r=(glyph.querySelector('.vf-notehead')||glyph).getBoundingClientRect(),p={clientX:r.x+r.width/2,clientY:r.y+r.height/2,pointerId:18,button:0,ctrlKey:ctrl,bubbles:true};host.setPointerCapture=()=>{};host.dispatchEvent(new PointerEvent('pointerdown',p));host.dispatchEvent(new PointerEvent('pointerup',p));};
 let before=doc();check(JSON.stringify(notes(before))==='[[60,0,96],[62,192,288],[64,480,576]]','fixture note positions');
 check(JSON.stringify(rests(before))==='[[96,96],[288,192]]','fixture unequal rests');
 const other=JSON.stringify(before.notes.filter(n=>n.track===before.tracks[1]).map(n=>[n.on.tick,n.off.tick,n.on.data[1]]));
 pick('[data-midi-rest-tick="96"][data-midi-rest-track="0"]');pick('[data-midi-rest-tick="288"][data-midi-rest-track="0"]',true);
 check(window.NodevisionState.midiSelectionCount===2,'both nonconsecutive rests selected');
 key('Delete');check(JSON.stringify(rests(doc()))==='[[96,96],[288,192]]','ordinary delete leaves selected rests');
 key('Delete',{shiftKey:true});let after=doc();check(JSON.stringify(notes(after))==='[[60,0,96],[62,96,192],[64,192,288]]','shift-delete moves surviving notes by cumulative removed time');
 check(JSON.stringify(lyrics(after))==='[[96,"1","middle"],[192,"1","last"],[192,"hidden","hidden"]]','visible and hidden lyrics follow their original notes');
 check(melismaForLyric(after.tracks[0],lyricsForTrack(after.tracks[0])[0].event).end===288,'melisma endpoint moves across measure boundary');
 check(JSON.stringify(after.notes.filter(n=>n.track===after.tracks[1]).map(n=>[n.on.tick,n.off.tick,n.on.data[1]]))===other&&lyricsForTrack(after.tracks[1])[0].tick===0,'other track unchanged');
 check(host.querySelector('[data-midi-lyric-tick="96"]'),'editor renders shifted lyric');
 key('z',{ctrlKey:true});check(JSON.stringify(rests(doc()))==='[[96,96],[288,192]]'&&JSON.stringify(lyrics(doc()))===JSON.stringify(lyrics(before)),'undo restores both rests and all verses');
 key('Backspace',{shiftKey:true});check(JSON.stringify(notes(doc()))==='[[60,0,96],[62,96,192],[64,192,288]]','shift-backspace deletes the restored selection');
 key('z',{ctrlKey:true});key('y',{ctrlKey:true});after=doc();check(JSON.stringify(lyrics(after))==='[[96,"1","middle"],[192,"1","last"],[192,"hidden","hidden"]]','redo restores lyric positions');
 await window.saveMIDIFile('cursor-sync.mid',{notify:false});const saved=parseMidiDocument(await fetch('/Notebook/cursor-sync.mid?lyric-sync').then(r=>r.arrayBuffer()));
 check(JSON.stringify(lyrics(saved))===JSON.stringify(lyrics(after))&&melismaForLyric(saved.tracks[0],lyricsForTrack(saved.tracks[0])[0].event).end===288,'saved MIDI preserves verses and melisma');
 const output=document.createElement('div');document.body.append(output);const {renderPublishedScore}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPublishedRenderer.mjs');renderPublishedScore(output,saved,{isVisible:()=>true},800);
 check(output.textContent.includes('middle')&&output.textContent.includes('last'),'published HTML score renders moved lyrics');output.remove();
 pick('[data-midi-score-pitch="64"]');check(key('ArrowUp')&&notes(doc())[2][0]===66,'G-major E moves to F sharp');key('z',{ctrlKey:true});check(notes(doc())[2][0]===64,'staff move undo');key('y',{ctrlKey:true});check(notes(doc())[2][0]===66,'staff move redo');
 const htmlCell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'sync-score.html'}),htmlRoot=htmlCell.querySelector('#editor-root');
 htmlRoot.focus();const selection=document.createRange();selection.selectNodeContents(htmlRoot);selection.collapse(false);getSelection().removeAllRanges();getSelection().addRange(selection);window.HTMLWysiwygTools.saveCurrentSelection();
 const widgetToolbar=document.createElement('div');document.body.append(widgetToolbar);await (await import('/ToolbarJSONfiles/insertMediaWidget.mjs')).initToolbarWidget(widgetToolbar);
 [...widgetToolbar.querySelectorAll('button')].find(button=>button.textContent==='Insert MIDI Score').click();let source;for(let i=0;i<100&&!source;i++){await pause(30);source=document.querySelector('[data-source]');}
 source.value='cursor-sync.mid';source.closest('form').requestSubmit();let widget;for(let i=0;i<200;i++){widget=htmlRoot.querySelector('[data-nv-midi-score]');if(widget?.shadowRoot?.querySelector('svg'))break;await pause(40);}
 check(widget?.shadowRoot?.textContent.includes('middle')&&widget.shadowRoot.textContent.includes('last'),'HTML editor publishes the shifted lyrics from the saved MIDI');
 await window.__nvActiveHtmlEditorContext.save('sync-score.html');
 const view=document.createElement('div'),iframe=document.createElement('iframe');view.style.cssText='position:relative;width:800px;height:600px';view.append(iframe);document.body.append(view);
 await (await import('/PanelInstances/ViewPanels/FileViewers/ViewHTML.mjs')).renderFile('sync-score.html',view,iframe,'/Notebook',{background:true});
 let published;for(let i=0;i<250;i++){published=view.querySelector('[data-nv-midi-score]');if(published?.shadowRoot?.querySelector('svg'))break;await pause(40);}
 check(published?.shadowRoot?.textContent.includes('middle')&&published.shadowRoot.textContent.includes('last'),'saved HTML File View renders the shifted lyrics');view._dispose();view.remove();widgetToolbar.remove();
 return {passed:true,checks};
})()

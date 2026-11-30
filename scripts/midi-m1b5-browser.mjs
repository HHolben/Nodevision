// Nodevision/scripts/midi-m1b5-browser.mjs
// This expression checks a disposable MIDI score through the authenticated workspace without disabling browser protections.
(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 const check=(value,message)=>{if(!value)throw Error(message); checks.push(message);}; const checks=[]; const stage=value=>{document.body.dataset.m1b5Stage=value;}; stage('login');
 const form=document.querySelector('#login-form'); check(Boolean(form),'login form available');
 form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell')?.classList.contains('hidden');i++)await pause(50);
 check(!document.querySelector('#app-shell')?.classList.contains('hidden'),'workspace login completed');
 stage('open'); const workspace=await import('/panels/workspace.mjs');
 const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'m1b5.mid'});
 const host=cell.querySelector('#midi-editor-root'),renderer=cell.querySelector('#vf-renderer');
 check(Boolean(host && renderer),'MIDI editor opened in workspace');
 for(let i=0;i<200&&!renderer.querySelector('.vf-notehead');i++)await pause(50);
 check(Boolean(renderer.querySelector('.vf-notehead')),'score noteheads rendered');
 check(renderer.querySelectorAll('[data-midi-staff-track]').length===2,'two staves rendered');
 stage('click'); const before=new Uint8Array(window.getEditorMIDI()), note=Array.from(renderer.querySelectorAll('.vf-notehead')).find(el=>{const b=el.getBoundingClientRect(), base=renderer.getBoundingClientRect();return b.x>base.x+105&&b.x<base.x+145;}); check(Boolean(note),'first pitched notehead available; rects='+JSON.stringify([...renderer.querySelectorAll('.vf-notehead')].slice(0,15).map(e=>e.getBoundingClientRect().toJSON()))); const r=note.getBoundingClientRect();
 renderer.setPointerCapture=()=>{}; const event={bubbles:true,cancelable:true,clientX:r.x+r.width/2,clientY:r.y+r.height/2,pointerId:1};
 renderer.dispatchEvent(new PointerEvent('pointerdown',event));renderer.dispatchEvent(new PointerEvent('pointerup',event));
 check(window.NodevisionState.currentMode==='MIDIediting','pointer keeps MIDI editing active');
 stage('duration'); window.NodevisionState.activeActionHandler('midiDurationEighth');
 const edited=new Uint8Array(window.getEditorMIDI());check(!before.every((v,i)=>v===edited[i]),'duration edit changes MIDI data; status='+host.querySelector('#midi-status')?.textContent+'; selected='+JSON.stringify(window.NodevisionState.midiSelectedType)+'; note='+JSON.stringify({x:r.x,y:r.y,w:r.width,h:r.height})+'; host='+JSON.stringify(renderer.getBoundingClientRect().toJSON()));
 stage('save'); await window.saveMIDIFile('m1b5.mid'); stage('fetch saved');
 const saved=new Uint8Array(await fetch('/Notebook/m1b5.mid?m1b5').then(r=>r.arrayBuffer()));
 check(saved.length===edited.length && saved.every((v,i)=>v===edited[i]),'authenticated save matches editor data');
 stage('complete'); return {checks,initialNoteheads:renderer.querySelectorAll('.vf-notehead').length,ties:renderer.querySelectorAll('.vf-stavetie').length};
})()

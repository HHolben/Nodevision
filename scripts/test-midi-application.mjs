// Run against a disposable Nodevision runtime, with its actual toolbar, editor host and save API.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const temp=await fs.mkdtemp('/tmp/nv-midi-app-');
process.env.NODEVISION_ROOT=temp;
const notes=(count)=>{const e=[];for(let i=0;i<count;i++)e.push(i?24:0,144,60+i%12,75,24,128,60+i%12,25);e.push(0x8f,0,255,47,0);return e};
const track=e=>[77,84,114,107,e.length>>>24,(e.length>>>16)&255,(e.length>>>8)&255,e.length&255,...e];
const fixture=count=>Buffer.from([77,84,104,100,0,0,0,6,0,1,0,2,1,224,...track(notes(count)),...track([0,255,3,5,104,101,108,108,111,0,176,7,100,0,255,47,0])]);
await fs.mkdir(path.join(temp,'Notebook'),{recursive:true});
for(const n of [100,1000,10000,50000])await fs.writeFile(path.join(temp,'Notebook',`midi-${n}.mid`),fixture(n));
const {default:createApp}=await import('../ApplicationSystem/server.mjs');
const app=await createApp({runtimeRoot:temp,applicationSystemRoot:path.join(repo,'ApplicationSystem'),nodeModulesDir:path.join(repo,'ApplicationSystem/node_modules'),host:'127.0.0.1',port:0});
const server=http.createServer(app);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
const profile=path.join(temp,'browser');
const browser=spawn('chromium',['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--window-size=1200,900','--remote-debugging-port=0',`--user-data-dir=${profile}`,`http://127.0.0.1:${server.address().port}/`],{stdio:['ignore','ignore','pipe']});
try {
 const endpoint=await new Promise((resolve,reject)=>{let s='';const timer=setTimeout(()=>reject(Error('Chromium endpoint timeout')),20000);browser.stderr.on('data',d=>{s+=d;const m=s.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1])}});browser.on('exit',()=>reject(Error('Chromium exited')))});
 const ws=new WebSocket(endpoint);await new Promise((ok,fail)=>{ws.onopen=ok;ws.onerror=fail});let seq=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}};
 const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});
 const target=(await call('Target.getTargets')).targetInfos.find(t=>t.type==='page');const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
 await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
 for(let i=0;i<200;i++){const r=await call('Runtime.evaluate',{expression:"location.origin !== 'null' && document.readyState === 'complete'",returnByValue:true},sessionId);if(r.result?.value)break;await new Promise(r=>setTimeout(r,50));}
 const expr=`(async()=>{const pause=ms=>new Promise(r=>setTimeout(r,ms));while(document.readyState!=='complete')await pause(50);
 const login=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'admin',password:'admin'})});if(!login.ok)throw Error('login '+login.status);
 const toolbar=await import('/panels/createToolbar.mjs');await toolbar.createToolbar();
 const hostmod=await import('/PanelInstances/EditorPanels/GraphicalEditorParts/GetGraphicalEditorHost.mjs');
 const updater=await import('/PanelInstances/EditorPanels/GraphicalEditorParts/UpdateGraphicalEditor.mjs');
 const root=document.createElement('div');if(${JSON.stringify(process.env.NV_MIDI_TEST_CELL === '1')})root.className='panel-cell';root.style.cssText='position:fixed;left:0;top:80px;width:1000px;height:700px;z-index:10000;background:white';document.body.appendChild(root);
 window.__nvSvgLinePointerProbe=[]; const result={runs:[],checks:[]};const check=(v,msg)=>{if(!v)throw Error(msg);result.checks.push(msg)};
 const stats=(start)=>{const records=window.__nvSvgLinePointerProbe.slice(start);let times=[],t;for(const r of records){if(r.label==='toolbar:updateToolbarState:start')t=r.time;if(r.label==='toolbar:updateToolbarState:end'&&t!==undefined){times.push(r.time-t);t=undefined}}return {rebuilds:times.length,toolbarMs:times.reduce((a,b)=>a+b,0)}};
 const tick=()=>new Promise(requestAnimationFrame);const key=(k,ctrl=false)=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key:k,ctrlKey:ctrl,bubbles:true,cancelable:true}));
 for(const count of [100,1000,10000,50000]){
 const path='midi-'+count+'.mid';let t=performance.now();const panel=await hostmod.setupPanel(root,{filePath:path});const open=performance.now()-t;
 const host=root.querySelector('[data-nv-graphical-editor-root]'),renderer=host.querySelector('#vf-renderer');renderer.setPointerCapture=()=>{};const note=renderer.querySelector('.vf-stavenote');check(note,'note rendered '+count);const r=note.getBoundingClientRect();const opts={bubbles:true,cancelable:true,clientX:r.x+r.width/2,clientY:r.y+r.height/2,pointerId:1};
 const original=new Uint8Array(await fetch('/Notebook/'+path).then(r=>r.arrayBuffer()));await window.saveMIDIFile(path);const untouched=new Uint8Array(await fetch('/Notebook/'+path+'?untouched').then(r=>r.arrayBuffer()));const equal=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);check(equal(original,untouched),'untouched save is byte-identical '+count);
 let start=window.__nvSvgLinePointerProbe.length;t=performance.now();renderer.dispatchEvent(new PointerEvent('pointerdown',opts));renderer.dispatchEvent(new MouseEvent('mousedown',opts));renderer.dispatchEvent(new PointerEvent('pointerup',opts));renderer.dispatchEvent(new MouseEvent('click',opts));const select=performance.now()-t;const toolbarSelection=stats(start);const modeAfterSelection=window.NodevisionState.currentMode;
 check(modeAfterSelection==='MIDIediting','selection retains MIDI mode '+count);check(toolbarSelection.rebuilds<=1,'selection avoids repeated toolbar rebuilds '+count);
 const selectControl={value:'q',dispatchEvent(){window.NodevisionState.activeActionHandler({q:'midiDurationQuarter','8':'midiDurationEighth'}[this.value]);}};start=window.__nvSvgLinePointerProbe.length;t=performance.now();selectControl.value='q';selectControl.dispatchEvent(new Event('change',{bubbles:true}));const duration=performance.now()-t;const toolbarDuration=stats(start);
 const durationSamples=[];start=window.__nvSvgLinePointerProbe.length;for(let i=0;i<20;i++){t=performance.now();selectControl.value=i%2?'q':'8';selectControl.dispatchEvent(new Event('change',{bubbles:true}));durationSamples.push(performance.now()-t)}const toolbarRepeatedDuration=stats(start);
 const dirty=window.NodevisionState.fileIsDirty;let failed=false;try{await window.saveMIDIFile('.')}catch{failed=true}check(failed&&window.NodevisionState.fileIsDirty,'failed save keeps dirty '+count);await window.saveMIDIFile(path);const saved=new Uint8Array(await fetch('/Notebook/'+path+'?saved').then(r=>r.arrayBuffer()));check(dirty,'edit marks dirty '+count);check(!window.NodevisionState.fileIsDirty,'successful save clears dirty '+count);check(!equal(original,saved),'edit changes saved MIDI '+count);check(equal(original.slice(-25),saved.slice(-25)),'unrelated second track preserved '+count);
 key('z',true);check(window.NodevisionState.fileIsDirty,'undo after save marks dirty '+count);key('y',true);check(!window.NodevisionState.fileIsDirty&&equal(new Uint8Array(window.getEditorMIDI()),saved),'redo returns to saved state '+count);
 await updater.updateGraphicalEditor(path,{force:true,host});check(equal(new Uint8Array(window.getEditorMIDI()),saved),'reopened file matches saved data '+count);
 result.runs.push({count,open,select,duration,durationSamples,toolbarSelection,toolbarDuration,toolbarRepeatedDuration,modeAfterSelection,mounted:renderer.querySelectorAll('.vf-stavenote').length});
 panel.destroy();root.replaceChildren();await tick();
 }
 root.remove();return result})()`;
 const res=await call('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true},sessionId);if(res.exceptionDetails)throw Error(res.exceptionDetails.exception?.description||res.exceptionDetails.text);console.log('NV_MIDI_RESULT '+JSON.stringify(res.result.value));ws.close();
} finally {browser.kill();await new Promise(resolve=>server.close(resolve));await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100})}

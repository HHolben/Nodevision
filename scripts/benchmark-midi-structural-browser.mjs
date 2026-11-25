// Run with Chromium installed and permission to bind a loopback server.
import http from 'node:http'; import fs from 'node:fs/promises'; import { spawn } from 'node:child_process';
const root=new URL('../ApplicationSystem/public/',import.meta.url).pathname.replace(/\/$/,'');
const counts = process.env.NV_MIDI_SIZES ? process.env.NV_MIDI_SIZES.split(',').map(Number) : [100,1000,10000,50000];
const traceFile = process.env.NV_MIDI_TRACE;
const trials = Number(process.env.NV_MIDI_TRIALS || 20);
const warmups = Number(process.env.NV_MIDI_WARMUPS || 3);
const groupBenchmark = process.env.NV_MIDI_GROUP === "1";
const html=`<!doctype html><div id="host" style="width:900px;height:600px"></div><pre id="result">pending</pre><script type="module">
const durationControl = (scope=document) => {
 const existing=scope.querySelector('#midi-editor-root select'); if(existing)return existing;
 const action=window.NodevisionState.activeActionHandler;
 return {value:'q',dispatchEvent(){action({w:'midiDurationWhole',h:'midiDurationHalf',q:'midiDurationQuarter','8':'midiDurationEighth'}[this.value]);}};
};

window.NodevisionState={};window.__toolbar=[];let fixture;
const fetch0=window.fetch;window.fetch=async(u,o)=>String(u).includes('fixture.mid')?new Response(fixture):String(u)==='/api/save'?new Response(JSON.stringify({success:true})):fetch0(u,o);
const make=count=>{const events=[];for(let i=0;i<count;i++)events.push(i?24:0,144,60+i%12,75,24,128,60+i%12,25);events.push(0x8f,0,255,47,0);let n=events.length;const bytes=new Uint8Array(22+n);bytes.set([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,n>>>24,(n>>>16)&255,(n>>>8)&255,n&255]);bytes.set(events,22);return bytes};
try { const editor=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditor.mjs'); const out=[];
const key=(key,shiftKey=false)=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key,ctrlKey:key==='z'||key==='y',shiftKey,bubbles:true,cancelable:true}));
const tick=()=>new Promise(requestAnimationFrame); const stats=a=>{a.sort((x,y)=>x-y);return {median:+a[Math.floor(a.length/2)].toFixed(2),p95:+a[Math.ceil(a.length*.95)-1].toFixed(2),max:+a.at(-1).toFixed(2)}};
for(const count of ${JSON.stringify(counts)}) { fixture=make(count); await editor.renderEditor('fixture.mid',document.querySelector('#host')); const area=document.querySelector('#midi-editing-area'),root=document.querySelector('#vf-renderer');root.setPointerCapture=()=>{};
 const positions=count%3===1?[['middle',0.5],['last',1],['first',0]]:[['last',1],['first',0],['middle',0.5]];
 for(const [name,fraction] of positions) { if(globalThis.gc)gc();area.scrollTop=area.scrollHeight*fraction;area.dispatchEvent(new Event('scroll'));await tick();await tick();const groups=Array.from(root.querySelectorAll('.vf-stavenote')),group=groups[name==='first'?0:name==='last'?groups.length-1:Math.floor(groups.length/2)],r=group.getBoundingClientRect();root.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:r.x+r.width/2,clientY:r.y+r.height/2,pointerId:1}));root.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1}));
 const duration=[],undo=[],redo=[],insert=[],del=[],visual=[],samples=[];
 const timed=(action, instrument=false)=>{window.__midiScoreProfile=instrument?[]:null;const start=performance.now();action();const ms=performance.now()-start;if(instrument)samples.push(window.__midiScoreProfile);window.__midiScoreProfile=null;return ms};
 for(let i=-${warmups};i<${trials};i++){const select=durationControl(document);const measured=i>=0, sample=i===0;
 let a,b,c,d,e;const actions=[
 ()=>{a=timed(()=>{select.value='q';select.dispatchEvent(new Event('change',{bubbles:true}))},sample);b=timed(()=>key('z'),sample);c=timed(()=>key('y'),sample);key('z');},
 ()=>{d=timed(()=>window.NodevisionMIDITools.insertMidiNote(108,'8'),sample);key('z');},
 ()=>{e=timed(()=>key('Delete'),sample);key('z');}
 ];
 const offset=(i+${warmups})%3;for(let j=0;j<3;j++)actions[(j+offset)%3]();
 const start=performance.now();await tick();await tick();const v=performance.now()-start;
 if(measured){duration.push(a);undo.push(b);redo.push(c);insert.push(d);del.push(e);visual.push(v);}
 }
 let groupDelete=null, groupUndo=null, groupSelection=0;
 if (${groupBenchmark}) {
   const gs=Array.from(root.querySelectorAll('.vf-stavenote')).map(el=>({el,r:el.getBoundingClientRect()})).sort((a,b)=>a.r.y-b.r.y||a.r.x-b.r.x);
   const click=(item,shift)=>{const r=item.r;root.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:r.x+r.width/2,clientY:r.y+r.height/2,pointerId:1,shiftKey:shift}));root.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1}));};
   click(gs[0],false);click(gs[9],true);
   const selected=Object.assign({},...window.__toolbar).midiSelectionCount;
   if(selected<2)throw Error('group benchmark selection: '+selected);groupSelection=selected;
   const deletes=[],undos=[];for(let i=-${warmups};i<${trials};i++){let t=performance.now();key('Delete');const d=performance.now()-t;t=performance.now();key('z');const u=performance.now()-t;if(i>=0){deletes.push(d);undos.push(u)}await tick();}
   groupDelete=stats(deletes);groupUndo=stats(undos);
 }
 const stageSummary=samples.flat().reduce((acc,x)=>{const p=acc[x.stage] ||= {ms:0,count:0,systemsReflowed:0,systemsRemounted:0};p.ms+=x.ms;p.count++;p.systemsReflowed+=x.systemsReflowed||0;p.systemsRemounted+=x.systemsRemounted||0;return acc},{});
 out.push({count,position:name,duration:stats(duration),insert:stats(insert),delete:stats(del),undo:stats(undo),redo:stats(redo),groupSelection,groupDelete,groupUndo,visual:stats(visual),mounted:root.querySelectorAll('.vf-stavenote').length,stageSummary});
 }} document.querySelector('#result').textContent=JSON.stringify(out);
} catch(e){document.querySelector('#result').textContent='FAIL '+e.stack;}
</script>`;
const server=http.createServer(async(req,res)=>{try{const p=new URL(req.url,'http://localhost').pathname;if(p==='/'){res.setHeader('Content-Type','text/html');return res.end(html)}if(p==='/panels/createToolbar.mjs'){res.setHeader('Content-Type','text/javascript');return res.end('export function updateToolbarState(s){window.__toolbar.push(s)}')}if(p==='/panels/workspace.mjs'){res.setHeader('Content-Type','text/javascript');return res.end('export async function ensureMidEditorModeLayout(){}')}if(p==='/utils/notebookPath.mjs'){res.setHeader('Content-Type','text/javascript');return res.end('export const normalizeNotebookRelativePath=x=>x;export const toNotebookAssetUrl=x=>x')}const data=await fs.readFile(root+p);res.setHeader('Content-Type',p.endsWith('.js')||p.endsWith('.mjs')?'text/javascript':'application/octet-stream');res.end(data)}catch(e){res.statusCode=404;res.end(String(e))}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const profile=await fs.mkdtemp('/tmp/nv-midi-bench-');
const browser=spawn('chromium',['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--js-flags=--expose-gc','--remote-debugging-port=0',`--user-data-dir=${profile}`,`http://127.0.0.1:${server.address().port}/`],{stdio:['ignore','ignore','pipe']});
try {
 const endpoint=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('Chromium debugging endpoint timeout')),15000);browser.stderr.on('data',data=>{output+=data;const m=output.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1]);}});browser.on('exit',()=>reject(Error('Chromium exited')));});
 const ws=new WebSocket(endpoint);await new Promise((ok,fail)=>{ws.onopen=ok;ws.onerror=fail});let sequence=0;const pending=new Map();let traceResolve;const traceDone=new Promise(resolve=>{traceResolve=resolve});ws.onmessage=e=>{const msg=JSON.parse(e.data);if(msg.method==='Tracing.tracingComplete')traceResolve(msg.params.stream);if(msg.id&&pending.has(msg.id)){const {resolve,reject}=pending.get(msg.id);pending.delete(msg.id);msg.error?reject(Error(msg.error.message)):resolve(msg.result)}};
 const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
 if(traceFile) await call('Tracing.start',{categories:'devtools.timeline,blink.user_timing,disabled-by-default-devtools.timeline.invalidationTracking,disabled-by-default-devtools.timeline.stack',transferMode:'ReturnAsStream'});
 const targets=await call('Target.getTargets');const page=targets.targetInfos.find(t=>t.type==='page');const {sessionId}=await call('Target.attachToTarget',{targetId:page.targetId,flatten:true});
 const until=Date.now()+300000;let result='pending';while(Date.now()<until){const r=await call('Runtime.evaluate',{expression:"document.querySelector('#result')?.textContent || 'pending'",returnByValue:true},sessionId);result=r.result.value;if(result&&result!=='pending')break;await new Promise(r=>setTimeout(r,100));}
 if(result==='pending'||result.startsWith('FAIL'))throw Error(result);console.log(result);
 if(traceFile){await call('Tracing.end');const stream=await traceDone;const parts=[];while(true){const part=await call('IO.read',{handle:stream});parts.push(part.base64Encoded?Buffer.from(part.data,'base64'):Buffer.from(part.data));if(part.eof)break;}await call('IO.close',{handle:stream});await fs.writeFile(traceFile,Buffer.concat(parts));}
 ws.close();
} finally {browser.kill();server.close();await fs.rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:100});}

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
try { const before=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditor.mjs?variant=direct'); const after=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditor.mjs?variant=batched'); const out=[];
const key=(key,shiftKey=false)=>document.body.dispatchEvent(new KeyboardEvent('keydown',{key,ctrlKey:key==='z'||key==='y',shiftKey,bubbles:true,cancelable:true}));
const tick=()=>new Promise(requestAnimationFrame); const stats=a=>{a.sort((x,y)=>x-y);return {median:+a[Math.floor(a.length/2)].toFixed(2),p95:+a[Math.ceil(a.length*.95)-1].toFixed(2),max:+a.at(-1).toFixed(2)}};
const scenarios=[];
for(const count of ${JSON.stringify(counts)}) for(const position of ['first','middle','last']) for(const action of ['duration','insert','delete','undo','redo']) for(let trial=-${warmups};trial<${trials};trial++) scenarios.push({count,position,action,trial});
// A reproducible shuffle prevents position and action from tracking execution order.
let seed=0x4d494449; const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
for(let i=scenarios.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[scenarios[i],scenarios[j]]=[scenarios[j],scenarios[i]]}
scenarios.sort((a,b)=>(a.trial>=0)-(b.trial>=0));
for(const scenario of scenarios){
 const {count,position,action,trial}=scenario; const variants=random()<0.5?[['direct',before],['batched',after]]:[['batched',after],['direct',before]];
 for(const [variant,editor] of variants){
  fixture=make(count); window.__toolbar=[]; const host=document.querySelector('#host'); const cleanup=await editor.renderEditor('fixture.mid',host);
  const area=document.querySelector('#midi-editing-area'),root=document.querySelector('#vf-renderer');root.setPointerCapture=()=>{};
  area.scrollTop=area.scrollHeight*({first:0,middle:0.5,last:1}[position]);area.dispatchEvent(new Event('scroll'));await tick();await tick();
  const groups=Array.from(root.querySelectorAll('.vf-stavenote')),group=groups[position==='first'?0:position==='last'?groups.length-1:Math.floor(groups.length/2)];if(!group)throw Error('missing note');
  const r=group.getBoundingClientRect();root.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,clientX:r.x+r.width/2,clientY:r.y+r.height/2,pointerId:1}));root.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1}));
  const select=durationControl(document);const duration=()=>{select.value='q';select.dispatchEvent(new Event('change',{bubbles:true}))};
  if(action==='undo'||action==='redo')duration();if(action==='redo')key('z');await tick();await tick();
  const operations={duration,insert:()=>window.NodevisionMIDITools.insertMidiNote(108,'8'),delete:()=>key('Delete'),undo:()=>key('z'),redo:()=>key('y')};
  const start=performance.now();operations[action]();const handler=performance.now()-start;await tick();await tick();const twoFrames=performance.now()-start;
  if(trial>=0)out.push({count,position,action,variant,trial,handler,twoFrames,mounted:root.querySelectorAll('.vf-stavenote').length});
  cleanup?.();host.replaceChildren();
 }
}
 document.querySelector('#result').textContent=JSON.stringify(out);
} catch(e){document.querySelector('#result').textContent='FAIL '+e.stack;}
</script>`;
const server=http.createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');const p=url.pathname;if(p==='/'){res.setHeader('Content-Type','text/html');return res.end(html)}if(p==='/panels/createToolbar.mjs'){res.setHeader('Content-Type','text/javascript');return res.end('export function updateToolbarState(s){window.__toolbar.push(s)}')}if(p==='/panels/workspace.mjs'){res.setHeader('Content-Type','text/javascript');return res.end('export async function ensureMidEditorModeLayout(){}')}if(p==='/utils/notebookPath.mjs'){res.setHeader('Content-Type','text/javascript');return res.end('export const normalizeNotebookRelativePath=x=>x;export const toNotebookAssetUrl=x=>x')}let data=await fs.readFile(root+p);if(p.endsWith('/MIDIeditor.mjs')&&url.searchParams.get('variant')==='batched'){const source=data.toString();if(!source.includes('rendererDiv.appendChild(host);')||!source.includes('const newlyMounted = [];'))throw Error('fragment control transform no longer matches');data=source.replace('const newlyMounted = [];','const fragment = document.createDocumentFragment(); const newlyMounted = [];').replace('rendererDiv.appendChild(host);','fragment.appendChild(host);').replace('const highlightStart = scoreProfileStart();','if (fragment.childNodes.length) rendererDiv.appendChild(fragment); const highlightStart = scoreProfileStart();')}res.setHeader('Content-Type',p.endsWith('.js')||p.endsWith('.mjs')?'text/javascript':'application/octet-stream');res.end(data)}catch(e){res.statusCode=404;res.end(String(e))}});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const profile=await fs.mkdtemp('/tmp/nv-midi-bench-');
const browser=spawn('chromium',['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--js-flags=--expose-gc','--remote-debugging-port=0',`--user-data-dir=${profile}`,`http://127.0.0.1:${server.address().port}/`],{stdio:['ignore','ignore','pipe']});
try {
 const endpoint=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('Chromium debugging endpoint timeout')),15000);browser.stderr.on('data',data=>{output+=data;const m=output.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1]);}});browser.on('exit',()=>reject(Error('Chromium exited')));});
 const ws=new WebSocket(endpoint);await new Promise((ok,fail)=>{ws.onopen=ok;ws.onerror=fail});let sequence=0;const pending=new Map();let traceResolve;const traceDone=new Promise(resolve=>{traceResolve=resolve});ws.onmessage=e=>{const msg=JSON.parse(e.data);if(msg.method==='Tracing.tracingComplete')traceResolve(msg.params.stream);if(msg.id&&pending.has(msg.id)){const {resolve,reject}=pending.get(msg.id);pending.delete(msg.id);msg.error?reject(Error(msg.error.message)):resolve(msg.result)}};
 const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
 if(traceFile) await call('Tracing.start',{categories:'devtools.timeline,blink.user_timing,disabled-by-default-devtools.timeline.invalidationTracking,disabled-by-default-devtools.timeline.stack',transferMode:'ReturnAsStream'});
 const targets=await call('Target.getTargets');const page=targets.targetInfos.find(t=>t.type==='page');const {sessionId}=await call('Target.attachToTarget',{targetId:page.targetId,flatten:true});
 const until=Date.now()+3600000;let result='pending';while(Date.now()<until){const r=await call('Runtime.evaluate',{expression:"document.querySelector('#result')?.textContent || 'pending'",returnByValue:true},sessionId);result=r.result.value;if(result&&result!=='pending')break;await new Promise(r=>setTimeout(r,100));}
 if(result==='pending'||result.startsWith('FAIL'))throw Error(result);console.log(result);
 if(traceFile){await call('Tracing.end');const stream=await traceDone;const parts=[];while(true){const part=await call('IO.read',{handle:stream});parts.push(part.base64Encoded?Buffer.from(part.data,'base64'):Buffer.from(part.data));if(part.eof)break;}await call('IO.close',{handle:stream});await fs.writeFile(traceFile,Buffer.concat(parts));}
 ws.close();
} finally {browser.kill();server.close();await fs.rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:100});}

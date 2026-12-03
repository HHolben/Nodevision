// Nodevision/scripts/test-midi-m21.mjs
// This script runs authenticated MIDI composition and viewer acceptance in a disposable Nodevision runtime with Chromium sandboxing enabled. It saves its evidence separately from earlier milestone artifacts.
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
const {createCarolFixture}=await import('../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCarolFixture.mjs');
const {parseMidiDocument,serializeMidiDocument}=await import('../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs');
const initial=parseMidiDocument(createCarolFixture());
initial.tracks[0].events.find(event=>event.data[0]===255&&event.data[1]===88).data[3]=3;
for(const track of initial.tracks){track.endEvent.tick=3456;track.modified=true;}initial.modified=true;
await fs.writeFile(path.join(temp,'Notebook','m1c.mid'),Buffer.from(serializeMidiDocument(initial)));
const {default:createApp}=await import('../ApplicationSystem/server.mjs');
const app=await createApp({runtimeRoot:temp,applicationSystemRoot:path.join(repo,'ApplicationSystem'),nodeModulesDir:path.join(repo,'ApplicationSystem/node_modules'),host:'127.0.0.1',port:0});
const server=http.createServer(app); console.log('M1C: application created');await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
const profile=path.join(temp,'browser');
const browser=spawn('chromium',['--headless','--disable-gpu','--disable-dev-shm-usage','--window-size=1200,900','--remote-debugging-port=0',`--user-data-dir=${profile}`,`http://127.0.0.1:${server.address().port}/`],{stdio:['ignore','ignore','pipe']});
try {
 const endpoint=await new Promise((resolve,reject)=>{let s='';const timer=setTimeout(()=>reject(Error('Chromium endpoint timeout')),20000);browser.stderr.on('data',d=>{s+=d;const m=s.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1])}});browser.on('exit',()=>reject(Error('Chromium exited')))});
 console.log('M1C: Chromium endpoint ready'); const ws=new WebSocket(endpoint);await new Promise((ok,fail)=>{const timer=setTimeout(()=>{try{ws.close();}catch{} fail(Error('Chromium DevTools WebSocket timeout'));},10000);ws.onopen=()=>{clearTimeout(timer);ok();};ws.onerror=e=>{clearTimeout(timer);fail(e);};});let seq=0;const pending=new Map(), missing=new Map();let toolbarUpdates=0;ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}else if(process.env.NV_MIDI_TRACE==='1'){if(m.method==='Network.responseReceived'&&m.params.response.status===404){const name=new URL(m.params.response.url).pathname;missing.set(name,(missing.get(name)||0)+1);}if(m.method==='Runtime.consoleAPICalled'&&m.params.args?.[0]?.value==='Updating Toolbar state')toolbarUpdates++;}};
 const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});
 console.log('M1C: DevTools connected'); const target=(await call('Target.getTargets')).targetInfos.find(t=>t.type==='page');const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
 if(process.env.NV_MIDI_TRACE==='1'){await call('Network.enable',{},sessionId);await call('Runtime.enable',{},sessionId);}
 console.log('M1C: page navigation'); await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
 for(let i=0;i<200;i++){const r=await call('Runtime.evaluate',{expression:"location.origin !== 'null' && document.readyState === 'complete'",returnByValue:true},sessionId);if(r.result?.value)break;await new Promise(r=>setTimeout(r,50));}
 console.log('M1C: page ready'); const source=await fs.readFile(new URL('./midi-m21-browser.mjs',import.meta.url),'utf8');
 const flags=process.env.NV_MIDI_M22_CONTINUOUS==='1' ? 'window.__nvM22TestContinuous=true;' : process.env.NV_MIDI_M22_WRAPPED==='1' ? 'window.__nvM22TestWrapped=true;' : '';
 const expr=flags ? `${flags}\n${source}` : source;
 let timer;
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('MIDI workspace assertions timed out')),90000);});
 try {
  const res=await Promise.race([call('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true},sessionId),deadline]);
  if(res.exceptionDetails){const shot=await call('Page.captureScreenshot',{},sessionId);await fs.writeFile('/tmp/nodevision-m1c-failure.png',Buffer.from(shot.data,'base64'));throw Error(res.exceptionDetails.exception?.description||res.exceptionDetails.text);}
  const shot=await call('Page.captureScreenshot',{},sessionId);await fs.writeFile('/tmp/nodevision-m1c-workspace.png',Buffer.from(shot.data,'base64'));
  const savedBytes=await fs.readFile(path.join(temp,'Notebook','m1c.mid'));
  const finalDoc=parseMidiDocument(savedBytes.buffer.slice(savedBytes.byteOffset,savedBytes.byteOffset+savedBytes.byteLength));
  const expected=[[0,96,36],[96,288,43],[288,336,46],[336,384,45],[384,528,48],[528,576,47],[672,864,40],[1152,1248,38],[1248,1344,45],[1344,1536,49],[1536,1728,36],[1536,1728,43],[1728,1824,51],[1920,1968,60],[1968,2016,60],[2016,2064,60],[2304,2688,33],[2496,2520,55],[2520,2544,55],[2544,2616,54],[2616,2640,50],[2640,2736,48],[2640,2736,49],[2640,2736,52],[2880,2976,36]].map(([start,end,pitch])=>start>=2304?[start+240,end+240,pitch]:[start,end,pitch]);
  const actual=finalDoc.notes.filter(note=>note.track===finalDoc.tracks[0]).map(note=>[note.on.tick,note.off.tick,note.on.data[1]]).sort((a,b)=>a[0]-b[0]||a[2]-b[2]);
  if(JSON.stringify(actual)!==JSON.stringify(expected))throw Error('Saved cello notes do not match the reference structure');
  if(finalDoc.division!==96||finalDoc.tracks[0].endEvent.tick!==res.result.value.finalEnd||finalDoc.tracks[1].endEvent.tick!==3456||finalDoc.tracks[0].events.find(event=>event.data[0]===255&&event.data[1]===88)?.data[3]!==3)throw Error('Saved meter or track duration does not match the insertion reference');
  console.log('NV_M1F_REFERENCE_MATCH '+actual.length+' cello notes');
  const artifacts=process.env.NV_MIDI_ARTIFACT_DIR || path.join(repo,'docs/artifacts/m21');
  await fs.mkdir(artifacts,{recursive:true});await fs.copyFile(path.join(temp,'Notebook','m1c.mid'),path.join(artifacts,'composition.mid'));
  await fs.copyFile('/tmp/nodevision-m1c-workspace.png',path.join(artifacts,'editor.png'));
  console.log('NV_MIDI_RESULT '+JSON.stringify(res.result.value));if(process.env.NV_MIDI_TRACE==='1')console.log('NV_MIDI_TRACE '+JSON.stringify({missing:[...missing],toolbarUpdates}));ws.close();
 } catch(error) {
  const status=await Promise.race([call('Runtime.evaluate',{expression:"document.body.dataset.m1b5Stage",returnByValue:true},sessionId),new Promise(resolve=>setTimeout(()=>resolve(null),2000))]);
  console.error('MIDI workspace stage:',status?.result?.value ?? 'unresponsive'); throw error;
 } finally {clearTimeout(timer);}

} finally {browser.kill();server.closeAllConnections();await Promise.race([new Promise(resolve=>server.close(resolve)),new Promise(resolve=>setTimeout(resolve,2000))]);await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100})}

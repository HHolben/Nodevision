// Nodevision/scripts/test-graphical-nbt-conflict.mjs
// This script verifies graphical NBT conflict handling with independent writes to disposable Notebook files. It drives the production application through a sandboxed browser and checks the resulting files.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {gzipSync, gunzipSync} from 'node:zlib';
import {stopBrowser} from './r1/stop-browser.mjs';
import {parseNBT} from '../ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/ViewNBT/parseNBT.mjs';
import {fileURLToPath} from 'node:url';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const temp=await fs.mkdtemp('/tmp/nv-midi-app-');
process.env.NODEVISION_ROOT=temp;
const notes=(count)=>{const e=[];for(let i=0;i<count;i++)e.push(i?24:0,144,60+i%12,75,24,128,60+i%12,25);e.push(0x8f,0,255,47,0);return e};
const track=e=>[77,84,114,107,e.length>>>24,(e.length>>>16)&255,(e.length>>>8)&255,e.length&255,...e];
const fixture=count=>Buffer.from([77,84,104,100,0,0,0,6,0,1,0,2,1,224,...track(notes(count)),...track([0,255,3,5,104,101,108,108,111,0,176,7,100,0,255,47,0])]);
await fs.mkdir(path.join(temp,'Notebook'),{recursive:true});
const {createCarolFixture}=await import('../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCarolFixture.mjs');
await fs.writeFile(path.join(temp,'Notebook','m1c.mid'),Buffer.from(createCarolFixture()));
await fs.writeFile(path.join(temp,'Notebook','plain.txt'), 'Original text');
await fs.writeFile(path.join(temp,'Notebook','data.nbt'), Buffer.from([10,0,0,0]));
await fs.writeFile(path.join(temp,'Notebook','graph.nbt'), Buffer.from([10,0,0,0]));
await fs.writeFile(path.join(temp,'Notebook','gzip.nbt'), gzipSync(Buffer.from([10,0,0,0])));
await fs.writeFile(path.join(temp,'Notebook','drawing.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><rect width="10" height="10"/></svg>');
await fs.writeFile(path.join(temp,'Notebook','grid.csv'), 'old,value\n');
await fs.writeFile(path.join(temp,'Notebook','notes.md'), 'Original markdown\n');
const {createCelloStudyFixture,createThreeTrackFixture}=await import('../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMultiFixture.mjs');
await fs.writeFile(path.join(temp,'Notebook','long.mid'),Buffer.from(createCelloStudyFixture()));
await fs.writeFile(path.join(temp,'Notebook','multi.mid'),Buffer.from(createThreeTrackFixture()));
await fs.writeFile(path.join(temp,'Notebook','carols.html'), '<!doctype html><html><head><title>Carols</title></head><body><p>Before music</p><p>After music</p></body></html>');
const {default:createApp}=await import('../ApplicationSystem/server.mjs');
const app=await createApp({runtimeRoot:temp,applicationSystemRoot:path.join(repo,'ApplicationSystem'),nodeModulesDir:path.join(repo,'ApplicationSystem/node_modules'),host:'127.0.0.1',port:0});
const server=http.createServer(app); console.log('M1C: application created');await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
const profile=path.join(temp,'browser');
const browser=spawn('chromium',['--headless','--disable-gpu','--disable-dev-shm-usage','--window-size=1200,900','--remote-debugging-port=0',`--user-data-dir=${profile}`,`http://127.0.0.1:${server.address().port}/`],{stdio:['ignore','ignore','pipe']});
try {
 const endpoint=await new Promise((resolve,reject)=>{let s='';const timer=setTimeout(()=>reject(Error('Chromium endpoint timeout')),20000);browser.stderr.on('data',d=>{s+=d;const m=s.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1])}});browser.on('exit',()=>reject(Error('Chromium exited')))});
 console.log('M1C: Chromium endpoint ready'); const ws=new WebSocket(endpoint);await new Promise((ok,fail)=>{const timer=setTimeout(()=>{try{ws.close();}catch{} fail(Error('Chromium DevTools WebSocket timeout'));},10000);ws.onopen=()=>{clearTimeout(timer);ok();};ws.onerror=e=>{clearTimeout(timer);fail(e);};});let seq=0,unexpectedDialog=null;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Page.javascriptDialogOpening'){unexpectedDialog=m.params;void call('Page.handleJavaScriptDialog',{accept:true},m.sessionId); }if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}};
 const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});
 console.log('M1C: DevTools connected'); const target=(await call('Target.getTargets')).targetInfos.find(t=>t.type==='page');const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
 await call('Page.enable',{},sessionId);console.log('M1C: page navigation'); await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
 for(let i=0;i<200;i++){const r=await call('Runtime.evaluate',{expression:"location.origin !== 'null' && document.readyState === 'complete'",returnByValue:true},sessionId);if(r.result?.value)break;await new Promise(r=>setTimeout(r,50));}
 console.log('M1C: page ready'); const expr=await fs.readFile(new URL('./graphical-nbt-conflict-browser.mjs',import.meta.url),'utf8');
 let timer;
 let lastStage = '';
 const watcher = setInterval(async () => {
  try {
   const state = await call('Runtime.evaluate', { expression: 'document.body.dataset.externalStage || ""', returnByValue: true }, sessionId);
   const stage = state.result?.value;
   if (!stage || stage === lastStage) return;
   lastStage = stage;
   if (stage === 'gzip') { const bytes = gzipSync(Buffer.from([10,0,0,0])); bytes[9] ^= 1; await fs.writeFile(path.join(temp, 'Notebook', 'gzip.nbt'), bytes); }
   if (stage === 'graph') await fs.writeFile(path.join(temp, 'Notebook', 'graph.nbt'), Buffer.from([10,0,1,65,0]));
   if (stage === 'graph2') await fs.writeFile(path.join(temp, 'Notebook', 'graph.nbt'), Buffer.from([10,0,1,66,0]));
   if (stage === 'nbt') await fs.writeFile(path.join(temp, 'Notebook', 'data.nbt'), Buffer.from([10,0,1,65,0]));
   if (stage === 'nbt2') await fs.writeFile(path.join(temp, 'Notebook', 'data.nbt'), Buffer.from([10,0,1,66,0]));
   if (stage === 'text') await fs.writeFile(path.join(temp, 'Notebook', 'plain.txt'), 'External text');
   if (stage === 'text2') await fs.writeFile(path.join(temp, 'Notebook', 'plain.txt'), 'External text two');
   if (stage === 'svg') await fs.writeFile(path.join(temp, 'Notebook', 'drawing.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><circle r="8"/></svg>');
   if (stage === 'svg2') await fs.writeFile(path.join(temp, 'Notebook', 'drawing.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><rect id="external-two"/></svg>');
   if (stage === 'csv') await fs.writeFile(path.join(temp, 'Notebook', 'grid.csv'), 'external,value\n');
   if (stage === 'csv2') await fs.writeFile(path.join(temp, 'Notebook', 'grid.csv'), 'external2,value\n');
   if (stage === 'markdown') await fs.writeFile(path.join(temp, 'Notebook', 'notes.md'), 'External markdown\n');
   if (stage === 'markdown2') await fs.writeFile(path.join(temp, 'Notebook', 'notes.md'), 'External markdown two\n');
   await call('Runtime.evaluate', { expression: `document.body.dataset.externalDone = ${JSON.stringify(stage)}` }, sessionId);
  } catch (error) { console.error('External fixture write failed:', error); }
 }, 100);
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('MIDI workspace assertions timed out')),60000);});
 try {
  const res=await Promise.race([call('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true},sessionId),deadline]);
  if(unexpectedDialog) throw Error(`Unexpected native ${unexpectedDialog.type}: ${unexpectedDialog.message}`);
  if(res.exceptionDetails){const shot=await call('Page.captureScreenshot',{},sessionId);await fs.writeFile(path.join(temp, 'nodevision-m1d1-failure.png'),Buffer.from(shot.data,'base64'));throw Error(res.exceptionDetails.exception?.description||res.exceptionDetails.text);}
  const walk = async directory => (await Promise.all((await fs.readdir(directory, { withFileTypes: true })).map(async item => item.isDirectory() ? walk(path.join(directory, item.name)) : [path.join(directory, item.name)]))).flat();
  const backups = await walk(path.join(temp, 'UserSettings', 'NotebookBackups'));
  const backupBytes = await Promise.all(backups.map(file => fs.readFile(file)));
  assert.ok(backupBytes.some(bytes => bytes.equals(Buffer.from([10,0,1,66,0]))));
  const graph = parseNBT(await fs.readFile(path.join(temp, 'Notebook', 'graph.nbt')));
  assert.ok(graph.blocks.length > 0);
  const compressed = await fs.readFile(path.join(temp, 'Notebook', 'gzip.nbt'));
  assert.equal(compressed[0], 0x1f); assert.equal(compressed[1], 0x8b);
  assert.ok(parseNBT(gunzipSync(compressed)).blocks.length > 0);
  const shot=await call('Page.captureScreenshot',{},sessionId);await fs.writeFile(path.join(temp, 'nodevision-m1d1-workspace.png'),Buffer.from(shot.data,'base64'));
  console.log('NV_MIDI_RESULT '+JSON.stringify(res.result.value));ws.close();
 } catch(error) {
  const status=await Promise.race([call('Runtime.evaluate',{expression:"document.body.dataset.m1b5Stage",returnByValue:true},sessionId),new Promise(resolve=>setTimeout(()=>resolve(null),2000))]);
  console.error('MIDI workspace stage:',status?.result?.value ?? 'unresponsive'); throw error;
 } finally {clearTimeout(timer);clearInterval(watcher);}

} finally {await stopBrowser(browser);server.closeAllConnections();await Promise.race([new Promise(resolve=>server.close(resolve)),new Promise(resolve=>setTimeout(resolve,2000))]);await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100})}

// Nodevision/scripts/test-external-conflict.mjs
// This script verifies authenticated HTML and MIDI conflicts with independent writes to disposable Notebook files. It drives the production application through a sandboxed browser and checks the resulting files.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {stopBrowser} from './r1/stop-browser.mjs';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const temp=await fs.mkdtemp('/tmp/nv-midi-app-');
process.env.NODEVISION_ROOT=temp;
const notes=(count)=>{const e=[];for(let i=0;i<count;i++)e.push(i?24:0,144,60+i%12,75,24,128,60+i%12,25);e.push(0x8f,0,255,47,0);return e};
const track=e=>[77,84,114,107,e.length>>>24,(e.length>>>16)&255,(e.length>>>8)&255,e.length&255,...e];
const fixture=count=>Buffer.from([77,84,104,100,0,0,0,6,0,1,0,2,1,224,...track(notes(count)),...track([0,255,3,5,104,101,108,108,111,0,176,7,100,0,255,47,0])]);
await fs.mkdir(path.join(temp,'Notebook'),{recursive:true});
const {createCarolFixture}=await import('../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCarolFixture.mjs');
await fs.writeFile(path.join(temp,'Notebook','m1c.mid'),Buffer.from(createCarolFixture()));
const originalMidi = await fs.readFile(path.join(temp,'Notebook','m1c.mid'));
const externalMidiOne = Buffer.from(originalMidi), externalMidiTwo = Buffer.from(originalMidi);
const lyricOffset = originalMidi.indexOf(Buffer.from('Winter'));
assert.ok(lyricOffset >= 0); externalMidiOne[lyricOffset] = 83; externalMidiTwo[lyricOffset] = 83; externalMidiTwo[lyricOffset + 1] = 97;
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
 console.log('M1C: Chromium endpoint ready'); const ws=new WebSocket(endpoint);await new Promise((ok,fail)=>{const timer=setTimeout(()=>{try{ws.close();}catch{} fail(Error('Chromium DevTools WebSocket timeout'));},10000);ws.onopen=()=>{clearTimeout(timer);ok();};ws.onerror=e=>{clearTimeout(timer);fail(e);};});let seq=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}};
 const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});
 console.log('M1C: DevTools connected'); const target=(await call('Target.getTargets')).targetInfos.find(t=>t.type==='page');const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
 console.log('M1C: page navigation'); await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
 for(let i=0;i<200;i++){const r=await call('Runtime.evaluate',{expression:"location.origin !== 'null' && document.readyState === 'complete'",returnByValue:true},sessionId);if(r.result?.value)break;await new Promise(r=>setTimeout(r,50));}
 console.log('M1C: page ready'); const expr=await fs.readFile(new URL('./external-conflict-browser.mjs',import.meta.url),'utf8');
 let timer;
 let lastStage = '';
 const watcher = setInterval(async () => {
  try {
   const state = await call('Runtime.evaluate', { expression: 'document.body.dataset.externalStage || ""', returnByValue: true }, sessionId);
   const stage = state.result?.value;
   if (!stage || stage === lastStage) return;
   lastStage = stage;
   if (stage === 'html') await fs.writeFile(path.join(temp, 'Notebook', 'carols.html'), '<!doctype html><html><body><p>External HTML</p></body></html>');
   if (stage === 'html2') await fs.writeFile(path.join(temp, 'Notebook', 'carols.html'), '<!doctype html><html><body><p>External HTML Two</p></body></html>');
   if (stage === 'midi') await fs.writeFile(path.join(temp, 'Notebook', 'm1c.mid'), externalMidiOne);
   if (stage === 'midi2') await fs.writeFile(path.join(temp, 'Notebook', 'm1c.mid'), externalMidiTwo);
   await call('Runtime.evaluate', { expression: `document.body.dataset.externalDone = ${JSON.stringify(stage)}` }, sessionId);
  } catch (error) { console.error('External fixture write failed:', error); }
 }, 100);
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('MIDI workspace assertions timed out')),30000);});
 try {
  const res=await Promise.race([call('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true},sessionId),deadline]);
  if(res.exceptionDetails){const shot=await call('Page.captureScreenshot',{},sessionId);await fs.writeFile(path.join(temp, 'nodevision-m1d1-failure.png'),Buffer.from(shot.data,'base64'));throw Error(res.exceptionDetails.exception?.description||res.exceptionDetails.text);}
  assert.match(await fs.readFile(path.join(temp,'Notebook','carols.html'),'utf8'), /Replacement HTML/);
  const walk = async directory => (await Promise.all((await fs.readdir(directory, { withFileTypes: true })).map(async item => item.isDirectory() ? walk(path.join(directory, item.name)) : [path.join(directory, item.name)]))).flat();
  const backups = await walk(path.join(temp, 'UserSettings', 'NotebookBackups'));
  const backupBytes = await Promise.all(backups.map(file => fs.readFile(file)));
  assert.ok(backupBytes.some(bytes => bytes.toString('utf8').includes('External HTML Two')));
  assert.ok(backupBytes.some(bytes => bytes.equals(externalMidiTwo)));
  const shot=await call('Page.captureScreenshot',{},sessionId);await fs.writeFile(path.join(temp, 'nodevision-m1d1-workspace.png'),Buffer.from(shot.data,'base64'));
  console.log('NV_MIDI_RESULT '+JSON.stringify(res.result.value));ws.close();
 } catch(error) {
  const status=await Promise.race([call('Runtime.evaluate',{expression:"document.body.dataset.m1b5Stage",returnByValue:true},sessionId),new Promise(resolve=>setTimeout(()=>resolve(null),2000))]);
  console.error('MIDI workspace stage:',status?.result?.value ?? 'unresponsive'); throw error;
 } finally {clearTimeout(timer);clearInterval(watcher);}

} finally {await stopBrowser(browser);server.closeAllConnections();await Promise.race([new Promise(resolve=>server.close(resolve)),new Promise(resolve=>setTimeout(resolve,2000))]);await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100})}

// Nodevision/scripts/test-world-conflict.mjs
// This script verifies Virtual World conflict handling with independent writes to disposable Notebook files. It drives the production application through a sandboxed browser and checks the resulting files.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const temp=await fs.mkdtemp('/tmp/nv-world-app-');
process.env.NODEVISION_ROOT=temp;
await fs.mkdir(path.join(temp,'Notebook'),{recursive:true});
await fs.copyFile(path.join(repo, 'ApplicationSystem/public/BuiltIn/Mobs/Mammals/BrownHare/BrownHare.html'), path.join(temp, 'Notebook/creature.html'));
await fs.writeFile(path.join(temp,'Notebook','sample.stl'), 'solid old\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid old\n');
await fs.writeFile(path.join(temp,'Notebook','world.html'), '<!doctype html><html><body><script id="nodevision-metaworld" type="application/json">{"name":"Original","objects":[]}</script></body></html>');
const {default:createApp}=await import('../ApplicationSystem/server.mjs');
const app=await createApp({runtimeRoot:temp,applicationSystemRoot:path.join(repo,'ApplicationSystem'),nodeModulesDir:path.join(repo,'ApplicationSystem/node_modules'),host:'127.0.0.1',port:0});
const server=http.createServer(app); console.log('World fixture: application created');await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
const profile=path.join(temp,'browser');
const browser=spawn('chromium',['--headless','--disable-gpu','--disable-dev-shm-usage','--window-size=1200,900','--remote-debugging-port=0',`--user-data-dir=${profile}`,`http://127.0.0.1:${server.address().port}/`],{stdio:['ignore','ignore','pipe']});
try {
 const endpoint=await new Promise((resolve,reject)=>{let s='';const timer=setTimeout(()=>reject(Error('Chromium endpoint timeout')),20000);browser.stderr.on('data',d=>{s+=d;const m=s.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1])}});browser.on('exit',()=>reject(Error('Chromium exited')))});
 console.log('World fixture: Chromium endpoint ready'); const ws=new WebSocket(endpoint);await new Promise((ok,fail)=>{const timer=setTimeout(()=>{try{ws.close();}catch{} fail(Error('Chromium DevTools WebSocket timeout'));},10000);ws.onopen=()=>{clearTimeout(timer);ok();};ws.onerror=e=>{clearTimeout(timer);fail(e);};});let seq=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}};
 const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});
 console.log('World fixture: DevTools connected'); const target=(await call('Target.getTargets')).targetInfos.find(t=>t.type==='page');const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
 console.log('World fixture: page navigation'); await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
 for(let i=0;i<200;i++){const r=await call('Runtime.evaluate',{expression:"location.origin !== 'null' && document.readyState === 'complete'",returnByValue:true},sessionId);if(r.result?.value)break;await new Promise(r=>setTimeout(r,50));}
 console.log('World fixture: page ready'); const expr=await fs.readFile(new URL('./world-conflict-browser.mjs',import.meta.url),'utf8');
 let timer;
 let lastStage = '';
 const watcher = setInterval(async () => {
  try {
   const state = await call('Runtime.evaluate', { expression: 'document.body.dataset.externalStage || ""', returnByValue: true }, sessionId);
   const stage = state.result?.value;
   if (!stage || stage === lastStage) return;
   lastStage = stage;
   if (stage === 'draft-change') await fs.writeFile(path.join(temp, 'Notebook', 'world.html'), '<!doctype html><html><body><script id="nodevision-metaworld" type="application/json">{"name":"Changed before draft restore","objects":[]}</script></body></html>');
   if (stage === 'stl') await fs.writeFile(path.join(temp, 'Notebook', 'sample.stl'), 'solid external\nendsolid external\n');
   if (stage === 'world') await fs.writeFile(path.join(temp, 'Notebook', 'world.html'), '<!doctype html><html><body><script id="nodevision-metaworld" type="application/json">{"name":"External","objects":[]}</script></body></html>');
   if (stage === 'world2') await fs.writeFile(path.join(temp, 'Notebook', 'world.html'), '<!doctype html><html><body><script id="nodevision-metaworld" type="application/json">{"name":"External two","objects":[]}</script></body></html>');
   await call('Runtime.evaluate', { expression: `document.body.dataset.externalDone = ${JSON.stringify(stage)}` }, sessionId);
  } catch (error) { console.error('External fixture write failed:', error); }
 }, 100);
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('World workspace assertions timed out')),60000);});
 try {
  const res=await Promise.race([call('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true},sessionId),deadline]);
  if(res.exceptionDetails){const shot=await call('Page.captureScreenshot',{},sessionId);await fs.writeFile(path.join(temp, 'nodevision-world-conflict-failure.png'),Buffer.from(shot.data,'base64'));throw Error(res.exceptionDetails.exception?.description||res.exceptionDetails.text);}
  const walk = async directory => (await Promise.all((await fs.readdir(directory, { withFileTypes: true })).map(async item => item.isDirectory() ? walk(path.join(directory, item.name)) : [path.join(directory, item.name)]))).flat();
  const backups = await walk(path.join(temp, 'UserSettings', 'NotebookBackups'));
  const backupBytes = await Promise.all(backups.map(file => fs.readFile(file)));
  assert.ok(backupBytes.some(bytes => bytes.toString('utf8').includes('External two')));
  assert.ok(backupBytes.some(bytes => bytes.toString('utf8').includes('Unsaved world')));
  assert.match(await fs.readFile(path.join(temp, 'Notebook', 'world.html'), 'utf8'), /Later object/);
  assert.match(await fs.readFile(path.join(temp, 'Notebook', 'sample.stl'), 'utf8'), /vertex 7 0 0/);
  assert.ok(backupBytes.some(bytes => bytes.toString('utf8').includes('solid external')));
  const shot=await call('Page.captureScreenshot',{},sessionId);await fs.writeFile(path.join(temp, 'nodevision-world-conflict-workspace.png'),Buffer.from(shot.data,'base64'));
  console.log('NV_WORLD_RESULT '+JSON.stringify(res.result.value));ws.close();
 } catch(error) {
  const status=await Promise.race([call('Runtime.evaluate',{expression:"document.body.dataset.m1b5Stage",returnByValue:true},sessionId),new Promise(resolve=>setTimeout(()=>resolve(null),2000))]);
  console.error('World workspace stage:',status?.result?.value ?? 'unresponsive'); throw error;
 } finally {clearTimeout(timer);clearInterval(watcher);}

} finally {browser.kill();server.closeAllConnections();await Promise.race([new Promise(resolve=>server.close(resolve)),new Promise(resolve=>setTimeout(resolve,2000))]);await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100})}

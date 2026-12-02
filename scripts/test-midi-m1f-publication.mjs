// Nodevision/scripts/test-midi-m1f-publication.mjs
// This script runs bounded authenticated HTML MIDI score checks in a disposable runtime with Chromium sandboxing enabled.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const artifacts=process.env.NV_MIDI_PUBLICATION_ARTIFACT_DIR || path.join(repo,'docs/artifacts/m1f');
const temp=await fs.mkdtemp('/tmp/nv-midi-app-');
process.env.NODEVISION_ROOT=temp;
const notes=(count)=>{const e=[];for(let i=0;i<count;i++)e.push(i?24:0,144,60+i%12,75,24,128,60+i%12,25);e.push(0x8f,0,255,47,0);return e};
const track=e=>[77,84,114,107,e.length>>>24,(e.length>>>16)&255,(e.length>>>8)&255,e.length&255,...e];
const fixture=count=>Buffer.from([77,84,104,100,0,0,0,6,0,1,0,2,1,224,...track(notes(count)),...track([0,255,3,5,104,101,108,108,111,0,176,7,100,0,255,47,0])]);
await fs.mkdir(path.join(temp,'Notebook','Copies Nested'),{recursive:true});
await fs.mkdir(path.join(temp,'Notebook','media'),{recursive:true});
await fs.writeFile(path.join(temp,'Notebook','media','pixel.png'),Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5xkAAAAASUVORK5CYII=','base64'));
const arrangementBytes=await fs.readFile(path.join(repo,'docs/artifacts/m1f/Notebook/carol.mid'));
await fs.copyFile(path.join(repo,'docs/artifacts/m1f/Notebook/carol.mid'),path.join(temp,'Notebook','carol.mid'));
const oldText='// Disposable older runtime fixture\n', oldHash=createHash('sha256').update(oldText).digest('hex');
await fs.mkdir(path.join(temp,'Notebook','NodevisionDependencies'),{recursive:true});
await fs.writeFile(path.join(temp,'Notebook','NodevisionDependencies',`score-${oldHash}.mjs`),oldText);
await fs.writeFile(path.join(temp,'Notebook','older.html'),`<!doctype html><html><head><title>Older score</title></head><body><p>Original content</p><div data-nv-midi-score="multi.mid"></div><script>/* nodevision-published-midi */ import("./NodevisionDependencies/score-${oldHash}.mjs");</script></body></html>`);
await fs.writeFile(path.join(temp,'Notebook','carols.html'), '<!doctype html><html><head><title>Carols</title></head><body><h1>Christmas carol studies</h1><p>Before music</p><img src="media/pixel.png" alt="Fixture image"><p>Original test melodies and historical commentary placeholder.</p><p>After music</p><h2>References</h2><p>Original disposable test material.</p></body></html>');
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
 console.log('M1C: page ready'); const expr=await fs.readFile(new URL('./midi-m1f-publication-browser.mjs',import.meta.url),'utf8');
 let timer;
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('MIDI workspace assertions timed out')),30000);});
 try {
  const res=await Promise.race([call('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true},sessionId),deadline]);
  if(res.exceptionDetails){const shot=await call('Page.captureScreenshot',{},sessionId);await fs.writeFile('/tmp/nodevision-m1d1-failure.png',Buffer.from(shot.data,'base64'));throw Error(res.exceptionDetails.exception?.description||res.exceptionDetails.text);}
  const shot=await call('Page.captureScreenshot',{},sessionId);await fs.writeFile('/tmp/nodevision-m1d2-editor.png',Buffer.from(shot.data,'base64'));
  console.log('NV_MIDI_RESULT '+JSON.stringify(res.result.value));
  const savedMidi=await fs.readFile(path.join(temp,'Notebook','carol.mid'));
  if(createHash('sha256').update(savedMidi).digest('hex')!==createHash('sha256').update(arrangementBytes).digest('hex'))throw Error('MIDI source changed during publication');
  const dest=path.join(artifacts,'Notebook');await fs.mkdir(artifacts,{recursive:true});await fs.cp(path.join(temp,'Notebook'),dest,{recursive:true});await fs.rm(path.join(dest,'older.html'),{force:true});await fs.rm(path.join(dest,'NodevisionDependencies',`score-${oldHash}.mjs`),{force:true});
  const relocated=path.join(temp,'relocated');await fs.cp(path.join(temp,'Notebook'),relocated,{recursive:true});
  const staticServer=http.createServer(async(req,res)=>{try {const pathname=new URL(req.url,'http://localhost').pathname;const file=path.resolve(relocated,'.'+decodeURIComponent(pathname));if(!file.startsWith(relocated+path.sep))throw Error('invalid path');const data=await fs.readFile(file);res.setHeader('Content-Type',file.endsWith('.mjs')?'text/javascript':file.endsWith('.html')?'text/html':'application/octet-stream');res.end(data);}catch{res.writeHead(404);res.end('missing');}});
  await new Promise(resolve=>staticServer.listen(0,'127.0.0.1',resolve));
  try {
   await call('Page.navigate',{url:`http://127.0.0.1:${staticServer.address().port}/carols.html`},sessionId);
   const result=await call('Runtime.evaluate',{expression:`(async()=>{for(let i=0;i<200;i++){const w=[...document.querySelectorAll('[data-nv-midi-score]')];if(w.length===2&&w.every(x=>x.shadowRoot?.querySelector('svg')))return w.map(x=>({source:x.dataset.nvMidiScore,status:x.shadowRoot.querySelector('[role=status]').textContent,systems:x.shadowRoot.querySelectorAll('.nv-published-score-system').length}));await new Promise(r=>setTimeout(r,50));}return [];})()`,awaitPromise:true,returnByValue:true},sessionId);
   if(result.result.value.length!==2||result.result.value.some(item=>item.source!=='carol.mid'||item.status))throw Error('Relocated score rendering failed');console.log('NV_M1F_STANDALONE '+JSON.stringify(result.result.value));
   const letter=await call('Page.printToPDF',{printBackground:true},sessionId);await fs.writeFile(path.join(artifacts,'letter.pdf'),Buffer.from(letter.data,'base64'));
   const a4=await call('Page.printToPDF',{printBackground:true,paperWidth:8.2677165,paperHeight:11.6929134},sessionId);await fs.writeFile(path.join(artifacts,'a4.pdf'),Buffer.from(a4.data,'base64'));
  } finally {staticServer.closeAllConnections();await new Promise(resolve=>staticServer.close(resolve));}
  ws.close();
 } catch(error) {
  const status=await Promise.race([call('Runtime.evaluate',{expression:"document.body.dataset.m1b5Stage",returnByValue:true},sessionId),new Promise(resolve=>setTimeout(()=>resolve(null),2000))]);
  console.error('MIDI workspace stage:',status?.result?.value ?? 'unresponsive'); throw error;
 } finally {clearTimeout(timer);}

} finally {browser.kill();server.closeAllConnections();await Promise.race([new Promise(resolve=>server.close(resolve)),new Promise(resolve=>setTimeout(resolve,2000))]);await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100})}

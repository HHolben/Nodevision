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
await fs.writeFile(path.join(temp,'Notebook','cursor-empty.mid'),Buffer.from([77,84,104,100,0,0,0,6,0,0,0,1,0,96,77,84,114,107,0,0,0,4,0,255,47,0]));
for(const [name,division] of [['cursor-odd.mid',97],['cursor-smpte.mid',0xe728]]){const bytes=await fs.readFile(path.join(temp,'Notebook','cursor-empty.mid'));bytes.writeUInt16BE(division,12);await fs.writeFile(path.join(temp,'Notebook',name),bytes);}
const mixerTrack1=[0,255,3,5,80,105,97,110,111,0,192,5,0,144,60,90,96,128,60,0,0,192,6,0,255,47,0];
const mixerTrack2=[0,255,3,5,67,101,108,108,111,0,144,64,70,0,145,67,80,0,153,36,80,96,128,64,0,0,129,67,0,0,137,36,0,0,255,47,0];
const mixerBytes=Buffer.from([77,84,104,100,0,0,0,6,0,1,0,3,0,96,...track(mixerTrack1),...track(mixerTrack2),...track([0,255,47,0])]);
await fs.writeFile(path.join(temp,'Notebook','mixer.mid'),mixerBytes);
await fs.writeFile(path.join(temp,'Notebook','mixer-second.mid'),mixerBytes);
if(process.env.NV_MIDI_REAL_SAMPLE_DIR){for(const name of ['piano','glockenspiel','marimba','cello','choir'])await fs.copyFile(path.join(process.env.NV_MIDI_REAL_SAMPLE_DIR,name+'.wav'),path.join(temp,'Notebook','nv-sample-'+name+'.wav'));}
const {default:createApp}=await import('../ApplicationSystem/server.mjs');
const app=await createApp({runtimeRoot:temp,applicationSystemRoot:path.join(repo,'ApplicationSystem'),nodeModulesDir:path.join(repo,'ApplicationSystem/node_modules'),host:'127.0.0.1',port:0});
const server=http.createServer(app);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
const profile=path.join(temp,'browser');
const browser=spawn('chromium',['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required','--window-size=1200,900','--remote-debugging-port=0',`--user-data-dir=${profile}`,`http://127.0.0.1:${server.address().port}/`],{stdio:['ignore','ignore','pipe']});
try {
 const endpoint=await new Promise((resolve,reject)=>{let s='';const timer=setTimeout(()=>reject(Error('Chromium endpoint timeout')),20000);browser.stderr.on('data',d=>{s+=d;const m=s.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1])}});browser.on('exit',()=>reject(Error('Chromium exited')))});
 const ws=new WebSocket(endpoint);await new Promise((ok,fail)=>{ws.onopen=ok;ws.onerror=fail});let seq=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}};
 const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});
 const target=(await call('Target.getTargets')).targetInfos.find(t=>t.type==='page');const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
 await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
 for(let i=0;i<200;i++){const r=await call('Runtime.evaluate',{expression:"location.origin !== 'null' && document.readyState === 'complete'",returnByValue:true},sessionId);if(r.result?.value)break;await new Promise(r=>setTimeout(r,50));}
 const expr=(await fs.readFile(new URL('./midi-samples-browser.mjs',import.meta.url),'utf8')).replace('__NV_REAL_SAMPLES__',JSON.stringify(Boolean(process.env.NV_MIDI_REAL_SAMPLE_DIR)));
 const res=await call('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true},sessionId);if(res.exceptionDetails)throw Error(res.exceptionDetails.exception?.description||res.exceptionDetails.text);console.log('NV_MIDI_RESULT '+JSON.stringify(res.result.value));ws.close();
} finally {browser.kill();await new Promise(resolve=>server.close(resolve));await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100})}

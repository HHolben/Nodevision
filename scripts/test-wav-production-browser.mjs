// Nodevision/scripts/test-wav-production-browser.mjs
// Run an authenticated WAV editing transaction through the production server and isolated persistence worker.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { pcmWav } from './wav-w4a-fixtures.mjs';
import { stopBrowser } from './r1/stop-browser.mjs';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = await fs.mkdtemp('/tmp/nv-r1-wav-app-'); process.env.NODEVISION_ROOT = temp;
let server, browser, ws;
try {
  await fs.mkdir(path.join(temp, 'Notebook'));
  const file = path.join(temp, 'Notebook', 'probe.wav'), original = path.join(temp, 'original.wav');
  const fixture = pcmWav({ channels:2 }); await fs.writeFile(file, fixture); await fs.writeFile(original, fixture);
  const exec = promisify(execFile); await fs.chmod(file, 0o640); await exec('setfacl', ['-m','u:12345:r--',file]);
  await exec('python3', ['-c', "import os,sys; os.setxattr(sys.argv[1], b'user.nv_r1', b'fixture')", file]);
  const acl = (await exec('getfacl', ['-cpn', file])).stdout, mode = (await fs.stat(file)).mode & 0o7777;
  const { default: createApp } = await import('../ApplicationSystem/server.mjs');
  const app = await createApp({ runtimeRoot:temp, applicationSystemRoot:path.join(repo,'ApplicationSystem'), nodeModulesDir:path.join(repo,'ApplicationSystem/node_modules'), host:'127.0.0.1', port:0 });
  server = http.createServer(app); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  browser = spawn('chromium', ['--headless','--disable-gpu','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=0',`--user-data-dir=${temp}/browser`,'about:blank'], { stdio:['ignore','ignore','pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output=''; const timer=setTimeout(() => reject(Error('Chromium endpoint timeout')),20000); browser.stderr.on('data',data => { output += data; const match=output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if(match){clearTimeout(timer);resolve(match[1]);} }); browser.on('exit',()=>reject(Error('Chromium exited'))); });
  ws = new WebSocket(endpoint); await new Promise((resolve,reject) => { ws.onopen=resolve; ws.onerror=reject; });
  let seq=0; const pending=new Map(); ws.onmessage=event => { const message=JSON.parse(event.data), request=pending.get(message.id); if(!request)return; pending.delete(message.id); message.error ? request.reject(Error(message.error.message)) : request.resolve(message.result); };
  const call=(method,params={},sessionId) => new Promise((resolve,reject) => { const id=++seq, timer=setTimeout(()=>{pending.delete(id);reject(Error(`${method} timeout`));},90000); pending.set(id,{ resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);} }); ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})); });
  const target=(await call('Target.getTargets')).targetInfos.find(item=>item.type==='page'); const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
  await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
  for(let i=0;i<200;i++){const result=await call('Runtime.evaluate',{expression:"location.origin !== 'null' && document.readyState === 'complete'",returnByValue:true},sessionId);if(result.result?.value)break;await new Promise(resolve=>setTimeout(resolve,50));}
  const expression=await fs.readFile(new URL('./wav-persistence-browser.mjs',import.meta.url),'utf8');
  if(process.env.NV_WAV_VISUAL_SCREENSHOT)await call('Runtime.evaluate',{expression:'window.__nvWavVisualCapture=true'},sessionId);
  const evaluation=call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true},sessionId);evaluation.catch(()=>{});
  if(process.env.NV_WAV_VISUAL_SCREENSHOT){let ready=false;for(let i=0;i<400&&!ready;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvWavVisualReady)',returnByValue:true},sessionId);ready=Boolean(state.result?.value);if(!ready)await new Promise(resolve=>setTimeout(resolve,50));}if(!ready)throw Error('WAV visual capture timed out');const shot=await call('Page.captureScreenshot',{},sessionId);await fs.writeFile(process.env.NV_WAV_VISUAL_SCREENSHOT,Buffer.from(shot.data,'base64'));await call('Runtime.evaluate',{expression:'window.__nvWavVisualResume()'},sessionId);}
  const result=await evaluation;
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  const python="import json,struct,sys,wave\ndef read(p):\n w=wave.open(p,'rb'); n=w.getnframes(); return w.getnchannels(),w.getframerate(),n,struct.unpack('<'+'h'*(n*w.getnchannels()),w.readframes(n))\nc,r,n,s=read(sys.argv[1]); _,_,_,o=read(sys.argv[2]); print(json.dumps({'channels':c,'rate':r,'frames':n,'changed':sum(s[i]!=o[i] for i in range(0,len(s),2)),'unmapped_equal':s[1::2]==o[1::2]}))";
  const decoded=JSON.parse((await exec('python3',['-c',python,file,original])).stdout);
  if(decoded.channels!==2 || decoded.rate!==48000 || decoded.frames!==4800 || !decoded.changed || !decoded.unmapped_equal)throw Error('Independent WAV decode did not match expected samples');
  assert.equal((await exec('getfacl', ['-cpn', file])).stdout, acl); assert.equal((await fs.stat(file)).mode & 0o7777, mode);
  assert.equal((await exec('python3', ['-c', "import os,sys; print(os.getxattr(sys.argv[1],b'user.nv_r1').decode())",file])).stdout.trim(),'fixture');
  console.log('R1_WAV_PRODUCTION '+JSON.stringify({ ...result.result.value, independentDecode:decoded }));
} finally {
  ws?.close(); await stopBrowser(browser); server?.closeAllConnections();
  if(server?.listening)await new Promise(resolve=>server.close(resolve));
  await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}

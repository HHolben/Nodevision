// Nodevision/scripts/test-control-mapping-browser.mjs
// Verify persisted Control Mappings across page reload and a real disposable server restart.
import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const temp=await fs.mkdtemp('/tmp/nv-control-mapping-');
let server,browser,ws;
const reserve=net.createServer(); await new Promise((resolve,reject)=>{reserve.once('error',reject);reserve.listen(0,'127.0.0.1',resolve);});
const port=reserve.address().port; await new Promise(resolve=>reserve.close(resolve));
async function startServer() {
  const child=spawn(process.execPath,['scripts/control-mapping-test-server.mjs'],{cwd:repo,env:{...process.env,NODEVISION_ROOT:temp,NV_MAPPING_TEST_PORT:String(port)},stdio:['ignore','pipe','pipe']});
  try { await new Promise((resolve,reject)=>{
    let output=''; const timer=setTimeout(()=>reject(Error('Control mapping server startup timed out')),30000);
    const read=data=>{output=(output+data).slice(-12000);if(output.includes('NV_MAPPING_SERVER_READY')){clearTimeout(timer);resolve();}};
    child.stdout.on('data',read);child.stderr.on('data',read);child.once('exit',code=>{clearTimeout(timer);reject(Error(`Control mapping server exited (${code}): ${output}`));});
  }); } catch (error) { child.kill('SIGTERM'); throw error; }
  return child;
}
async function stopServer(child) {
  if (!child || child.exitCode!==null) return;
  child.kill('SIGTERM');
  await new Promise(resolve=>{const timer=setTimeout(()=>{child.kill('SIGKILL');resolve();},10000);child.once('exit',()=>{clearTimeout(timer);resolve();});});
}
try {
  await fs.mkdir(path.join(temp,'Notebook'));
  await fs.writeFile(path.join(temp,'Notebook','mapping.html'),'<!doctype html><html><body><p>Original content</p></body></html>');
  await fs.writeFile(path.join(temp,'Notebook','mapping.txt'),'Original source');
  server=await startServer();
  browser=spawn('chromium',['--headless','--disable-gpu','--disable-dev-shm-usage','--window-size=1200,900','--remote-debugging-port=0',`--user-data-dir=${temp}/browser`,'about:blank'],{stdio:['ignore','ignore','pipe']});
  const endpoint=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('Chromium startup timed out')),20000);browser.stderr.on('data',data=>{output+=data;const match=output.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(match){clearTimeout(timer);resolve(match[1]);}});browser.once('exit',()=>reject(Error('Chromium exited')));});
  ws=new WebSocket(endpoint);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let sequence=0;const pending=new Map();
  ws.onmessage=event=>{const message=JSON.parse(event.data),item=pending.get(message.id);if(item){pending.delete(message.id);message.error?item.reject(Error(message.error.message)):item.resolve(message.result);}};
  const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error(`${method} timed out`));},params.awaitPromise?90000:20000);pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);}});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
  const target=(await call('Target.getTargets')).targetInfos.find(item=>item.type==='page');
  const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
  await call('Runtime.enable',{},sessionId);await call('Page.enable',{},sessionId);
  const navigate=async()=>{await call('Page.navigate',{url:`http://127.0.0.1:${port}/`},sessionId);for(let i=0;i<200;i++){const result=await call('Runtime.evaluate',{expression:"location.origin !== 'null' && document.readyState === 'complete'",returnByValue:true},sessionId);if(result.result?.value)return;await new Promise(resolve=>setTimeout(resolve,50));}throw Error('Application navigation timed out');};
  const source=await fs.readFile(new URL('./control-mapping-browser.mjs',import.meta.url),'utf8');
  const run=async phase=>{const result=await call('Runtime.evaluate',{expression:source.replace('__PHASE__',JSON.stringify(phase)),awaitPromise:true,returnByValue:true},sessionId);if(result.exceptionDetails)throw Error(`${phase}: ${result.exceptionDetails.exception?.description || result.exceptionDetails.text}`);console.log('NV_CONTROL_MAPPING_RESULT '+JSON.stringify(result.result.value));};
  await navigate();await run('configure');await navigate();await run('reload');await run('source');
  const key=async(key,code,keyCode,modifiers)=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:keyCode,modifiers},sessionId);await call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:keyCode,modifiers},sessionId);};
  await key('s','KeyS',83,2);await new Promise(resolve=>setTimeout(resolve,700));
  if(await fs.readFile(path.join(temp,'Notebook','mapping.txt'),'utf8')!=='Original source')throw Error('Source editor saved using the former shortcut');
  await key('F','KeyF',70,10);
  let savedSource='';for(let i=0;i<200;i++){savedSource=await fs.readFile(path.join(temp,'Notebook','mapping.txt'),'utf8');if(savedSource.includes('Source edit saved'))break;await new Promise(resolve=>setTimeout(resolve,50));}
  if(!savedSource.includes('Source edit saved'))throw Error('Configured physical key event did not save source content');
  const count=await call('Runtime.evaluate',{expression:'window.__nvMappingSourceCalls',returnByValue:true},sessionId);
  if(count.result?.value!==1)throw Error(`Source Save dispatched ${count.result?.value} times`);
  console.log('NV_CONTROL_MAPPING_SOURCE_RESULT '+JSON.stringify({oldShortcut:'inactive',configured:'saved once',input:'trusted DevTools keyboard events'}));
  await stopServer(server);server=await startServer();await navigate();await run('restart');await navigate();await run('restored');
  const disk=await fs.readFile(path.join(temp,'Notebook','mapping.html'),'utf8');
  if(!disk.includes('Saved using configured shortcut'))throw Error('Independent disk verification failed');
} finally {
  ws?.close();browser?.kill();await stopServer(server);await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}

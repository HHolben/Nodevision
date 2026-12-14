// Exercise real file actions and application-owned dialogs in a disposable workspace.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stopBrowser } from './r1/stop-browser.mjs';

const repo = resolve(fileURLToPath(new URL('..', import.meta.url))), temp = await mkdtemp('/tmp/nv-p2b-dialogs-');
process.env.NODEVISION_ROOT = temp; let app, server, browser, ws;
try {
  await mkdir(join(temp,'Notebook'));
  for (const name of ['delete.txt','keep.txt','rename.txt']) await writeFile(join(temp,'Notebook',name), name);
  const {default:createApp}=await import('../ApplicationSystem/server.mjs');
  app=await createApp({runtimeRoot:temp,applicationSystemRoot:join(repo,'ApplicationSystem'),nodeModulesDir:join(repo,'ApplicationSystem/node_modules'),host:'127.0.0.1',port:0});
  server=createServer(app); await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const origin=`http://localhost:${server.address().port}`;
  browser=spawn('/opt/brave.com/brave/brave',['--headless','--disable-gpu','--disable-dev-shm-usage','--remote-debugging-port=0',`--user-data-dir=${temp}/browser`,origin],{stdio:['ignore','ignore','pipe']});
  const endpoint=await new Promise((resolve,reject)=>{let data='';const timer=setTimeout(()=>reject(Error('Brave startup timed out')),20000);browser.stderr.on('data',chunk=>{data+=chunk;const match=data.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(match){clearTimeout(timer);resolve(match[1]);}});browser.once('exit',()=>reject(Error('Brave exited')));});
  ws=new WebSocket(endpoint);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let sequence=0;const pending=new Map();ws.onmessage=event=>{const message=JSON.parse(event.data),item=pending.get(message.id);if(item){pending.delete(message.id);clearTimeout(item.timer);message.error?item.reject(Error(message.error.message)):item.resolve(message.result);}};
  const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>reject(Error(`${method} timed out`)),20000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
  const target=(await call('Target.getTargets')).targetInfos.find(item=>item.type==='page');const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
  const evaluate=async expression=>{const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value;};
  const wait=async(expression,label)=>{for(let i=0;i<300;i++){const result=await evaluate(expression).catch(()=>null);if(result)return result;await new Promise(resolve=>setTimeout(resolve,50));}throw Error(`Timed out: ${label}`);};
  const click=async selector=>{const point=await evaluate(`(()=>{const node=document.querySelector(${JSON.stringify(selector)});if(!node)throw Error('Missing button');const r=node.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,x:point.x,y:point.y,button:'left',clickCount:1},sessionId);};
  await wait("document.querySelector('#login-form')",'login');
  await evaluate(`(()=>{const f=document.querySelector('#login-form');f.elements.username.value='admin';f.elements.password.value='admin';f.requestSubmit()})()`);
  await wait("document.querySelector('#app-shell') && !document.querySelector('#app-shell').classList.contains('hidden') && window.NodevisionState",'authentication');
  await evaluate(`(()=>{window.refreshFileManager=undefined;window.refreshGraphManager=undefined;window.NodevisionState.activePanelType='FileManager';window.NodevisionState.selectedFilesOwner='FileManager';})()`);
  const select=async path=>evaluate(`window.NodevisionState.selectedFiles=[{path:${JSON.stringify(path)},isDirectory:false}]`);
  const beginDelete=async()=>evaluate(`(()=>{window.__actionDone=false;window.__actionError='';import('/ToolbarCallbacks/file/DeleteFile.mjs').then(m=>m.default()).catch(e=>window.__actionError=e.message).finally(()=>window.__actionDone=true)})()`);
  await select('delete.txt');await beginDelete();await wait("document.querySelector('dialog[data-nodevision-decision=confirm][open]')",'delete confirmation');await click('dialog[data-nodevision-decision=confirm] button.secondary');await wait('window.__actionDone','cancel deletion');assert.equal(await readFile(join(temp,'Notebook','delete.txt'),'utf8'),'delete.txt');
  await beginDelete();await wait("document.querySelector('dialog[data-nodevision-decision=confirm][open]')",'stale confirmation');await select('keep.txt');await click('dialog[data-nodevision-decision=confirm] button.primary');await wait("document.querySelector('dialog[data-nodevision-decision=message][open]')",'stale selection message');await click('dialog[data-nodevision-decision=message] button.primary');await wait('window.__actionDone','stale deletion cancelled');assert.equal(await readFile(join(temp,'Notebook','delete.txt'),'utf8'),'delete.txt');assert.equal(await readFile(join(temp,'Notebook','keep.txt'),'utf8'),'keep.txt');
  await select('delete.txt');await beginDelete();await wait("document.querySelector('dialog[data-nodevision-decision=confirm][open]')",'confirmed deletion');await click('dialog[data-nodevision-decision=confirm] button.primary');await wait('window.__actionDone','deletion');await assert.rejects(readFile(join(temp,'Notebook','delete.txt')),{code:'ENOENT'});
  await evaluate(`(()=>{window.selectedFilePath='rename.txt';window.__actionDone=false;import('/ToolbarCallbacks/file/renameFile.mjs').then(m=>m.default()).catch(e=>window.__actionError=e.message).finally(()=>window.__actionDone=true)})()`);
  await wait("document.querySelector('.nodevision-dialog-overlay input')",'rename prompt');await evaluate(`(()=>{const input=document.querySelector('.nodevision-dialog-overlay input');input.value='renamed.txt';input.dispatchEvent(new Event('input',{bubbles:true}))})()`);await click('.nodevision-dialog-overlay button.primary');await wait('window.__actionDone','rename');assert.equal(await readFile(join(temp,'Notebook','renamed.txt'),'utf8'),'rename.txt');
  assert.equal(await evaluate('window.__actionError'),'');
  console.log('NV_P2B_DIALOGS '+JSON.stringify({deleteCancellation:true,staleSelectionRejected:true,confirmedDeletion:true,renameTextInput:true,applicationDialogs:true}));
} finally {ws?.close();await stopBrowser(browser);if(server)await new Promise(resolve=>server.close(resolve));await app?.locals?.dispose?.();await rm(temp,{recursive:true,force:true,maxRetries:8,retryDelay:200});}

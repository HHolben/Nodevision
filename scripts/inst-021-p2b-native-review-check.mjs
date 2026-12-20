// Visible controls only; Brave uses generated synthetic microphone input.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile, symlink } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stopBrowser } from './r1/stop-browser.mjs';
import { encodeWav } from '../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
const repo=resolve(fileURLToPath(new URL('..',import.meta.url))),temp=await mkdtemp('/tmp/nv-native-review-'),invalid=process.env.NV_P2B_INVALID_WAV || ''; let server,browser,ws;
try {
  await mkdir(join(temp,'UserSettings'));await writeFile(join(temp,'UserSettings','DefaultLayout.json'),JSON.stringify({workspace:{type:'row',children:[{type:'cell',id:'FileManager',module:'/PanelInstances/InfoPanels/FileManager.mjs',flex:'0 0 16%'},{type:'cell',id:'FileView',module:'/PanelInstances/ViewPanels/FileView.mjs',flex:'0 0 84%'}]}}));
  await mkdir(join(temp,'Notebook'));await symlink(join(repo,'ApplicationSystem'),join(temp,'ApplicationSystem'),'dir');
  const rate=48000,channels=[440,880].map(f=>Float32Array.from({length:rate},(_,i)=>.3*Math.sin(2*Math.PI*f*i/rate)));
  const fixture=join(temp,'fixture.wav');await writeFile(fixture,Buffer.from(encodeWav({sampleRate:rate,channels})));
  let original=Buffer.from(encodeWav({sampleRate:rate,channels:[new Float32Array(),new Float32Array()]}));
  if(invalid==='chunk'){original=Buffer.concat([original,Buffer.from('XTRA\0\0\0\0','binary')]);original.writeUInt32LE(original.length-8,4);}
  else if(invalid) original=Buffer.from('This is not a RIFF WAVE file.');
  const destination=join(temp,'Notebook','native-review.wav');await writeFile(destination,original);
  const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
  const origin=`http://localhost:${port}`,env={...process.env,NODEVISION_ROOT:temp,HOST:'127.0.0.1',PORT:String(port),NODEVISION_PHP_ENABLED:'0'};delete env.NODEVISION_MICROPHONE_SHELL;
  server=spawn(process.execPath,['start-servers.js'],{cwd:repo,env,stdio:['ignore','pipe','pipe']});let log='';for(const stream of [server.stdout,server.stderr])stream.on('data',chunk=>log+=chunk);
  for(let i=0;i<300;i++){try{if((await fetch(origin)).ok)break;}catch{}if(server.exitCode!==null)throw Error(`Runtime exited: ${log}`);await new Promise(r=>setTimeout(r,100));if(i===299)throw Error(`Runtime did not start: ${log}`);}
  browser=spawn('/opt/brave.com/brave/brave',['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--window-size=1280,1100','--use-fake-device-for-media-stream',`--use-file-for-fake-audio-capture=${fixture}`,'--remote-debugging-port=0',`--user-data-dir=${temp}/browser`,'about:blank'],{stdio:['ignore','ignore','pipe']});
  const endpoint=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('Brave startup timed out')),20000);browser.stderr.on('data',chunk=>{output+=chunk;const m=output.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1]);}});browser.once('exit',()=>reject(Error('Brave exited')));});
  ws=new WebSocket(endpoint);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let sequence=0,dialog;const pending=new Map(),requests=[];
  const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error(`${method} timed out`));},30000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
  ws.onmessage=event=>{const m=JSON.parse(event.data),p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);return;}if(m.method==='Page.javascriptDialogOpening')dialog=m.params;if(m.method==='Network.requestWillBeSent')requests.push({url:m.params.request.url,method:m.params.request.method});};
  const root=(await call('Target.getTargets')).targetInfos.find(t=>t.type==='page'),workspace=(await call('Target.attachToTarget',{targetId:root.targetId,flatten:true})).sessionId;
  await call('Runtime.enable',{},workspace);await call('Page.enable',{},workspace);await call('Network.enable',{},workspace);await call('Page.navigate',{url:origin},workspace);
  const pause=ms=>new Promise(r=>setTimeout(r,ms));
  const evaluate=async(session,expression)=>{const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},session);if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value;};
  const wait=async(fn,label,rounds=400)=>{for(let i=0;i<rounds;i++){const value=await Promise.resolve().then(fn).catch(()=>null);if(value)return value;await pause(50);}throw Error(`Timed out: ${label}`);};
  const waitDom=(session,expr,label)=>wait(()=>evaluate(session,expr),label);
  const click=async(session,selector)=>{const p=await evaluate(session,`(()=>{const b=document.querySelector(${JSON.stringify(selector)});if(!b||b.disabled||b.hidden)throw Error('Disabled, hidden or missing: '+${JSON.stringify(selector)});const r=b.getBoundingClientRect();if(!r.width||!r.height||r.top<0||r.bottom>innerHeight||r.left<0||r.right>innerWidth)throw Error('Not visible: '+${JSON.stringify(selector)});return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:'left',clickCount:1},session);};
  const key=async(session,key,code,number)=>{for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key,code,windowsVirtualKeyCode:number,nativeVirtualKeyCode:number},session);};
  await waitDom(workspace,"document.querySelector('#login-form')",'login');await pause(700);
  await click(workspace,'#login-form [name=username]');await call('Input.insertText',{text:'admin'},workspace);await click(workspace,'#login-form [name=password]');await call('Input.insertText',{text:'admin'},workspace);await click(workspace,'#login-form button[type=submit]');
  await waitDom(workspace,"document.querySelector('#app-shell')&&!document.querySelector('#app-shell').classList.contains('hidden')",'signed in');await pause(3000);
  await waitDom(workspace,"document.querySelector('#file-list a.file')",'file manager');await click(workspace,'#file-list a.file[data-full-path$="native-review.wav"]');await pause(500);
  await click(workspace,'#global-toolbar [data-heading="Edit"] > button');await waitDom(workspace,"document.querySelector('[data-heading=\"Graphical Editing\"] > button')",'graphical editing');await click(workspace,'[data-heading="Graphical Editing"] > button');await waitDom(workspace,"document.querySelector('[data-nv-wav-editor]')",'WAV editor');await click(workspace,'#global-toolbar [data-heading="Edit"] > button');await click(workspace,'[data-heading="Record Signal"] > button');
  await waitDom(workspace,"(()=>{const s=document.querySelector('[data-wav-field=source]');return s&&!s.disabled&&[...s.options].some(o=>o.dataset.discoveryOnly==='true')})()",'microphone source');
  const micIndex=await evaluate(workspace,"[...document.querySelector('[data-wav-field=source]').options].findIndex(o=>o.dataset.discoveryOnly==='true')");await click(workspace,'[data-wav-field=source]');for(let i=0;i<micIndex;i++)await key(workspace,'ArrowDown','ArrowDown',40);await key(workspace,'Enter','Enter',13);
  await waitDom(workspace,"(()=>{const b=document.querySelector('[data-wav-action=authorize-microphone]');return b&&!b.disabled&&!b.hidden})()",'authorize enabled');await click(workspace,'[data-wav-action=authorize-microphone]');
  const surface=await wait(async()=>(await call('Target.getTargets')).targetInfos.find(t=>t.type==='page'&&/^http:\/\/nodevision-microphone-[a-f0-9]+\.localhost:[0-9]+\/session\//.test(t.url)),'isolated microphone');
  const isolated=(await call('Target.attachToTarget',{targetId:surface.targetId,flatten:true})).sessionId;await call('Runtime.enable',{},isolated);await call('Page.enable',{},isolated);await waitDom(isolated,"document.readyState==='complete'&&document.querySelector('#discover')",'microphone page');
  await call('Browser.setPermission',{permission:{name:'microphone'},setting:'granted',origin:new URL(surface.url).origin});await call('Target.activateTarget',{targetId:surface.targetId});await waitDom(isolated,'document.hasFocus()','isolated focus');await click(isolated,'#discover');await waitDom(isolated,"document.querySelector('#microphone').options.length>1",'synthetic input discovery').catch(async e=>{console.error('DISCOVERY_STATUS',await evaluate(isolated,"document.body.innerText"));throw e;});
  await click(isolated,'#microphone');await key(isolated,'ArrowDown','ArrowDown',40);await key(isolated,'Enter','Enter',13);await click(isolated,'#channels');await key(isolated,'ArrowDown','ArrowDown',40);await key(isolated,'Enter','Enter',13);
  await waitDom(isolated,"!document.querySelector('#authorize').disabled",'isolated authorize enabled');await click(isolated,'#authorize');
  if(invalid){
    await waitDom(workspace,"(()=>{const b=document.querySelector('[data-wav-action=start]'),status=document.querySelector('[data-wav-recording=status]');return b&&b.textContent==='Record'&&b.disabled&&status?.textContent.startsWith('Recording unavailable:')})()",'unsupported WAV disables Record with explanation').catch(async e=>{console.error('WAV_STATE',await evaluate(workspace,"({record:document.querySelector('[data-wav-action=start]')?.outerHTML,status:document.querySelector('[data-wav-recording=status]')?.textContent,device:document.querySelector('[data-wav-recording=device-status]')?.textContent,editor:document.querySelector('[data-nv-wav-editor]')?.innerText})"));throw e;});
    const state=await evaluate(workspace,"({recordDisabled:document.querySelector('[data-wav-action=start]').disabled,toolbarStatus:document.querySelector('[data-wav-recording=status]').textContent,editorText:document.querySelector('[data-nv-wav-editor]').innerText})");
    const expected=invalid==='chunk'?'Recording cannot safely preserve WAV chunk XTRA':'Invalid or unsupported WAV: expected RIFF/WAVE header';assert.ok(state.editorText.includes(expected));assert.ok(state.toolbarStatus.includes(expected));
    assert.deepEqual(await readFile(destination),original,'unsupported WAV must not be modified');assert.equal(requests.some(r=>r.method==='POST'&&/\/browser-microphone\/sessions\/[^/]+\/requests$/.test(new URL(r.url).pathname)),false,'unsupported WAV must not submit acquisition');
    console.log('UNSUPPORTED_WAV_BLOCKED',JSON.stringify({recordDisabled:state.recordDisabled,toolbarStatus:state.toolbarStatus,underlyingReason:expected,unchanged:true,proposalSubmitted:false}));
  } else {
  await waitDom(workspace,"(()=>{const b=document.querySelector('[data-wav-action=start]');return b&&!b.disabled&&!b.hidden&&b.textContent==='Record'})()",'editor Record enabled');
  await call('Target.activateTarget',{targetId:root.targetId});
  // The CDP event reports the browser's native confirmation without overriding it.
  const recordingClick=click(workspace,'[data-wav-action=start]');await wait(()=>dialog,'native Review acquisition confirmation');assert.equal(dialog.type,'confirm');assert.match(dialog.message,/Review acquisition/);assert.match(dialog.message,/Start this acquisition/);console.log('NATIVE_REVIEW_OPENED',JSON.stringify({type:dialog.type,reviewTextPresent:true,requestedPermission:true}));
  await call('Page.handleJavaScriptDialog',{accept:true},workspace);await recordingClick;
  await waitDom(isolated,"document.querySelector('#proposal').textContent.includes('native-review.wav')&&!document.querySelector('#record').disabled",'isolated proposal received');console.log('NATIVE_REVIEW_PROPOSAL_RECEIVED');
  }
} finally {ws?.close();await stopBrowser(browser);await stopBrowser(server);await rm(temp,{recursive:true,force:true,maxRetries:8,retryDelay:200});}

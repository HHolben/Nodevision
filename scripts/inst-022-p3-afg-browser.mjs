// Disposable ordinary-startup Brave playback journey with a generated WAV.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeWav } from '../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { stopBrowser } from './r1/stop-browser.mjs';
const repo=resolve(fileURLToPath(new URL('..',import.meta.url))),temp=await mkdtemp('/tmp/nv-inst022-'); let server,browser,ws;
try {
  await mkdir(join(temp,'UserSettings')); await writeFile(join(temp,'UserSettings','DefaultLayout.json'),JSON.stringify({workspace:{type:'row',children:[{type:'cell',id:'FileManager',module:'/PanelInstances/InfoPanels/FileManager.mjs',flex:'0 0 16%'},{type:'cell',id:'FileView',module:'/PanelInstances/ViewPanels/FileView.mjs',flex:'0 0 84%'}]}}));
  await mkdir(join(temp,'Notebook')); await symlink(join(repo,'ApplicationSystem'),join(temp,'ApplicationSystem'),'dir');
  const rate=48000,frames=rate*3, channels=[440,880].map(f=>Float32Array.from({length:frames},(_,i)=>.2*Math.sin(2*Math.PI*f*i/rate)));
  const original=Buffer.from(encodeWav({sampleRate:rate,channels})); await writeFile(join(temp,'Notebook','play-test.wav'),original);
  const probe=createServer(); await new Promise(done=>probe.listen(0,'127.0.0.1',done)); const port=probe.address().port; await new Promise(done=>probe.close(done)); const origin=`http://localhost:${port}`;
  server=spawn(process.execPath,['start-servers.js'],{cwd:repo,env:{...process.env,NODEVISION_ROOT:temp,HOST:'127.0.0.1',PORT:String(port),NODEVISION_PHP_ENABLED:'0'},stdio:['ignore','pipe','pipe']});let log='';for(const s of [server.stdout,server.stderr])s.on('data',d=>log+=d);
  for(let i=0;i<300;i++){try{if((await fetch(origin)).ok)break;}catch{}if(server.exitCode!==null)throw Error(log);await new Promise(done=>setTimeout(done,100));if(i===299)throw Error('Server startup timed out');}
  browser=spawn('/opt/brave.com/brave/brave',['--headless','--no-sandbox','--mute-audio','--disable-gpu','--disable-dev-shm-usage','--window-size=1280,1100','--remote-debugging-port=0',`--user-data-dir=${temp}/browser`,'about:blank'],{stdio:['ignore','ignore','pipe']});
  const endpoint=await new Promise((done,fail)=>{let text='';const timer=setTimeout(()=>fail(Error('Brave startup timed out')),20000);browser.stderr.on('data',d=>{text+=d;const m=text.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);done(m[1]);}});browser.once('exit',()=>fail(Error('Brave exited')));});
  ws=new WebSocket(endpoint);await new Promise((done,fail)=>{ws.onopen=done;ws.onerror=fail;});let seq=0;const pending=new Map();
  const call=(method,params={},sessionId)=>new Promise((done,fail)=>{const id=++seq,timer=setTimeout(()=>{pending.delete(id);fail(Error(method+' timeout'));},30000);pending.set(id,{done,fail,timer});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
  const reviews=[];
  ws.onmessage=e=>{const m=JSON.parse(e.data),p=pending.get(m.id);if(p){pending.delete(m.id);clearTimeout(p.timer);m.error?p.fail(Error(m.error.message)):p.done(m.result);return;}if(m.method==='Page.javascriptDialogOpening'){reviews.push(m.params.message);void call('Page.handleJavaScriptDialog',{accept:true},m.sessionId).catch(()=>{});}};
  const root=(await call('Target.getTargets')).targetInfos.find(x=>x.type==='page'),session=(await call('Target.attachToTarget',{targetId:root.targetId,flatten:true})).sessionId;
  await call('Runtime.enable',{},session); await call('Page.enable',{},session);await call('Page.navigate',{url:origin},session);
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},session);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  const wait=async(expression,label,rounds=400)=>{for(let i=0;i<rounds;i++){const v=await evaluate(expression).catch(()=>null);if(v)return v;await new Promise(done=>setTimeout(done,50));}throw Error(`Timed out: ${label} ${JSON.stringify(await evaluate('document.body.innerText.slice(-4000)').catch(()=>null))}`);};
  const click=async selector=>{const p=await evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});if(!b||b.disabled||b.hidden)throw Error('Unavailable control '+${JSON.stringify(selector)});b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,h=document.elementFromPoint(x,y);if(h!==b&&!b.contains(h))throw Error('Control is covered: '+${JSON.stringify(selector)});return {x,y}})()`);for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:'left',clickCount:1},session);};
  const key=async(name,code,virtual)=>{for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:name,code,windowsVirtualKeyCode:virtual},session);};
  const fill=async(selector,value)=>{await click(selector);await call('Input.dispatchKeyEvent',{type:'keyDown',key:'a',code:'KeyA',windowsVirtualKeyCode:65,modifiers:2},session);await call('Input.dispatchKeyEvent',{type:'keyUp',key:'a',code:'KeyA',windowsVirtualKeyCode:65,modifiers:2},session);await call('Input.insertText',{text:value},session);await key('Tab','Tab',9);};
  await wait("document.querySelector('#login-form')",'login');await new Promise(done=>setTimeout(done,700));await click('#login-form [name=username]');await call('Input.insertText',{text:'admin'},session);await click('#login-form [name=password]');await call('Input.insertText',{text:'admin'},session);await click('#login-form button[type=submit]');await wait("document.querySelector('#app-shell')&&!document.querySelector('#app-shell').classList.contains('hidden')",'signed in');await new Promise(done=>setTimeout(done,3000));
  await wait("document.querySelector('#file-list a.file[data-full-path$=\"play-test.wav\"]')",'WAV file');await click('#file-list a.file[data-full-path$="play-test.wav"]');await click('#global-toolbar [data-heading="Edit"] > button');await click('[data-heading="Graphical Editing"] > button');await wait("document.querySelector('[data-nv-wav-editor]')?.__nvWavApi?.canSave()",'WAV editor');
  await click('#global-toolbar [data-heading="View"] > button');await wait("document.querySelector('[data-heading=\"Play Signal\"] > button')",'Play Signal menu');await click('[data-heading="Play Signal"] > button');await wait("document.querySelector('#sub-toolbar [data-wav-play-action=play]')",'playback toolbar');
  await click('[data-wav-play-action=refresh]');await wait("document.querySelector('[data-wav-playback=status]')?.textContent.includes('output')",'output refresh');
  await click('[data-wav-play-field=region]');await key('End','End',35);await key('Enter','Enter',13);
  await fill('[data-wav-play-field=start]','0'); await fill('[data-wav-play-field=end]','0.4');
  await click('[data-wav-play-field=device]');await key('End','End',35);await key('ArrowUp','ArrowUp',38);await key('Enter','Enter',13);
  await wait("document.querySelector('[data-wav-playback=afg-simulation]')&&!document.querySelector('[data-wav-playback=afg-simulation]').hidden",'AFG simulation');
  const seen=new Set();
  const findReview=async()=>{for(let i=0;i<200;i++){const t=(await call('Target.getTargets')).targetInfos.find(x=>!seen.has(x.targetId)&&x.url.startsWith('http://nodevision-instrument-')&&x.url.includes('/session/'));if(t){seen.add(t.targetId);return (await call('Target.attachToTarget',{targetId:t.targetId,flatten:true})).sessionId;}await new Promise(done=>setTimeout(done,100));}throw Error('Simulated output review did not open');};
  const reval=async(s,expression)=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},s);if(r.exceptionDetails)throw Error(r.exceptionDetails.text);return r.result.value;};
  const rwait=async(s,expression)=>{for(let i=0;i<400;i++){if(await reval(s,expression).catch(()=>false))return;await new Promise(done=>setTimeout(done,50));}throw Error('Review timed out: '+expression+' '+await reval(s,'document.body.innerText').catch(()=>''));};
  const rclick=async(s,selector)=>{await call('Page.bringToFront',{},s);const p=await reval(s,`(()=>{let b=document.querySelector(${JSON.stringify(selector)});if(!b||b.disabled)throw Error('Unavailable review control');let r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,...p,button:'left',clickCount:1},s);};
  for(const ch of ['CH1','CH2']){
    if(ch==='CH2'){await click('[data-afg-field=channel]');await key('End','End',35);await key('Enter','Enter',13);}
    assert.equal(await evaluate("document.querySelector('[data-afg-field=channel]').value"),ch);
    await click('[data-afg-action=preview]');await wait("!document.querySelector('[data-afg-action=review]').disabled",'AFG preview');
    await click('[data-afg-action=review]');const review=await findReview();await call('Runtime.enable',{},review);await call('Page.enable',{},review);
    await rwait(review,"document.querySelector('#upload')&&!document.querySelector('#upload').disabled");
    assert.match(await reval(review,'document.body.innerText'),new RegExp('Simulated AFG3102 '+ch));
    await rclick(review,'#upload');await rwait(review,"!document.querySelector('#configure').disabled");
    await rclick(review,'#configure');await rwait(review,"!document.querySelector('#enable').disabled");
    await rclick(review,'#enable');await rwait(review,"!document.querySelector('#disable').disabled");
    await call('Page.bringToFront',{},session);await wait("document.querySelector('[data-afg-simulation=graph]')?.textContent.includes('Decoded simulated instrument output')",'decoded simulated waveform');
    await rclick(review,'#disable');await rwait(review,"document.querySelector('#status').textContent.includes('disabled and verified')");
    await call('Page.bringToFront',{},session);await click('[data-afg-action=disable]');
    await wait("document.querySelector('[data-wav-playback=status]')?.textContent.includes('session closed')",'session closure');
  }
  assert.equal(await evaluate("document.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty()"),false);assert.deepEqual(await readFile(join(temp,'Notebook','play-test.wav')),original);
  console.log('NV_INST022_P3_AFG_BROWSER '+JSON.stringify({preview:true,isolatedUpload:true,separateConfiguration:true,separateEnable:true,decodedInstrumentWaveform:true,verifiedShutdown:true,channels:['CH1','CH2'],unchanged:true}));
} finally {ws?.close();await stopBrowser(browser);await stopBrowser(server);await rm(temp,{recursive:true,force:true,maxRetries:8,retryDelay:200});}

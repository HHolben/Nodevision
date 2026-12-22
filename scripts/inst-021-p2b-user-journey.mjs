// Single-tab user journey driven by visible controls in Brave with synthetic stereo audio.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile, symlink } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { stopBrowser } from './r1/stop-browser.mjs';
import { encodeWav } from '../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { parseWavFormat } from '../ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/WavFormat.mjs';

const repo=resolve(fileURLToPath(new URL('..',import.meta.url))),temp=await mkdtemp('/tmp/nv-p2b-single-');let server,browser,ws;
// Keep the fake source stereo even for a mono destination: this is the
// device behavior encountered during physical acceptance.
const outputChannels=Number(process.env.NV_P2B_OUTPUT_CHANNELS||2);
assert.ok(outputChannels===1||outputChannels===2,'NV_P2B_OUTPUT_CHANNELS must be 1 or 2');
try {
  await mkdir(join(temp,'UserSettings'));await writeFile(join(temp,'UserSettings','DefaultLayout.json'),JSON.stringify({workspace:{type:'row',children:[{type:'cell',id:'FileManager',module:'/PanelInstances/InfoPanels/FileManager.mjs',flex:'0 0 16%'},{type:'cell',id:'FileView',module:'/PanelInstances/ViewPanels/FileView.mjs',flex:'0 0 84%'}]}}));
  await mkdir(join(temp,'Notebook'));await symlink(join(repo,'ApplicationSystem'),join(temp,'ApplicationSystem'),'dir');
  const rate=48000, channels=[440,880].map(f=>Float32Array.from({length:rate},(_,i)=>.3*Math.sin(2*Math.PI*f*i/rate)));
  const fixture=join(temp,'fixture.wav');await writeFile(fixture,Buffer.from(encodeWav({sampleRate:rate,channels})));
  await writeFile(join(temp,'Notebook','single-tab.wav'),Buffer.from(encodeWav({sampleRate:rate,channels:Array.from({length:outputChannels},()=>new Float32Array())})));
  const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
  const origin=`http://localhost:${port}`;
  const runtimeEnv={...process.env,NODEVISION_ROOT:temp,HOST:'127.0.0.1',PORT:String(port),NODEVISION_PHP_ENABLED:'0'};
  if(process.env.NV_P2B_USE_INSTALL_SETTING==='1'){
    await mkdir(join(temp,'ServerSettings'),{recursive:true});
    await writeFile(join(temp,'ServerSettings','Instrumentation.json'),JSON.stringify({trustedMicrophoneShell:true}));
    delete runtimeEnv.NODEVISION_MICROPHONE_SHELL;
  } else runtimeEnv.NODEVISION_MICROPHONE_SHELL='1';
  server=spawn(process.execPath,['start-servers.js'],{cwd:repo,env:runtimeEnv,stdio:['ignore','pipe','pipe']});
  let serverLog='';for(const stream of [server.stdout,server.stderr])stream.on('data',chunk=>serverLog+=chunk);
  for(let i=0;i<300;i++){try{if((await fetch(origin)).ok)break;}catch{}if(server.exitCode!==null)throw Error(`Runtime exited: ${serverLog}`);await new Promise(resolve=>setTimeout(resolve,100));if(i===299)throw Error(`Runtime did not start: ${serverLog}`);}
  console.log('NV_P2B_PROGRESS test server ready');browser=spawn(process.env.NV_P2B_BROWSER||'/opt/brave.com/brave/brave',['--headless',...(process.env.NV_P2B_NO_SANDBOX==='1'?['--no-sandbox']:[]),'--mute-audio','--disable-gpu','--disable-dev-shm-usage',`--window-size=${process.env.NV_P2B_WINDOW_SIZE||'1280,1100'}`,'--use-fake-device-for-media-stream',`--use-file-for-fake-audio-capture=${fixture}`,'--remote-debugging-port=0',`--user-data-dir=${temp}/browser`,'about:blank'],{stdio:['ignore','ignore','pipe']});
  const endpoint=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(Error('Brave startup timed out')),20000);browser.stderr.on('data',chunk=>{if(process.env.NV_P2B_BROWSER_DEBUG==='1')process.stderr.write(chunk);output+=chunk;const match=output.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(match){clearTimeout(timer);resolve(match[1]);}});browser.once('exit',()=>reject(Error('Brave exited')));});
  console.log('NV_P2B_PROGRESS Brave debug endpoint available');ws=new WebSocket(endpoint);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});console.log('NV_P2B_PROGRESS Brave debug connected');
  let sequence=0;const pending=new Map(),contexts=new Map(),attached=new Map();
  const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error(`${method} timed out`));},30000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
  ws.onmessage=event=>{const message=JSON.parse(event.data),item=pending.get(message.id);if(item){pending.delete(message.id);clearTimeout(item.timer);message.error?item.reject(Error(message.error.message)):item.resolve(message.result);return;}if(message.method==='Runtime.executionContextCreated' && message.params.context.auxData?.isDefault){const context=message.params.context;contexts.set(context.auxData.frameId,{session:message.sessionId,id:context.id});}if(message.method==='Runtime.executionContextDestroyed'){for(const [id,c] of contexts)if(c.session===message.sessionId && c.id===message.params.executionContextId)contexts.delete(id);}if(message.method==='Target.attachedToTarget'){const {sessionId,targetInfo}=message.params;attached.set(targetInfo.targetId,sessionId);void call('Runtime.enable',{},sessionId).catch(()=>{});}};
  const root=(await call('Target.getTargets')).targetInfos.find(t=>t.type==='page');const rootSession=(await call('Target.attachToTarget',{targetId:root.targetId,flatten:true})).sessionId;
  await call('Runtime.enable',{},rootSession);await call('Page.enable',{},rootSession);await call('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:false,flatten:true},rootSession);
  await call('Page.navigate',{url:origin},rootSession);
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const rootEval=async expression=>{const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},rootSession);if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value;};
  const evalFrame=async(frameId,expression,userGesture=false)=>{const context=contexts.get(frameId);if(!context)throw Error(`Missing context for frame ${frameId}`);const result=await call('Runtime.evaluate',{expression,contextId:context.id,awaitPromise:true,returnByValue:true,userGesture},context.session);if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value;};
  const wait=async(fn,label,rounds=400)=>{for(let i=0;i<rounds;i++){const value=await fn().catch(()=>null);if(value)return value;await pause(50);}throw Error(`Timed out: ${label}`);};
  const getFrames=async()=>{const tree=(await call('Page.getFrameTree',{},rootSession)).frameTree;const out=[];const visit=node=>{out.push(node.frame);for(const child of node.childFrames||[])visit(child);};visit(tree);return out;};
  const workspace=await wait(async()=>{const frames=await getFrames();return frames.find(f=>f.url.startsWith(`${origin}/index.html?nodevisionShell=`)&&contexts.has(f.id));},'shell workspace');
  const shellOrigin=await rootEval('location.origin');assert.notEqual(shellOrigin,origin);
  const waitFrame=async(frame,expression,label,rounds)=>wait(()=>evalFrame(frame,expression),label,rounds);
  const click=async(frame,selector,iframe)=>{
    const point=await evalFrame(frame,`(()=>{const b=document.querySelector(${JSON.stringify(selector)});if(!b||b.disabled)throw Error('Disabled or missing control');let r=b.getBoundingClientRect();if(r.top<0||r.bottom>innerHeight||r.left<0||r.right>innerWidth){b.scrollIntoView({block:'center',inline:'nearest'});r=b.getBoundingClientRect();}if(r.width===0||r.height===0||r.top<0||r.bottom>innerHeight||r.left<0||r.right>innerWidth)throw Error('Control is outside visible viewport: '+${JSON.stringify(selector)}+' '+JSON.stringify({left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:innerWidth,height:innerHeight}));return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    const offset=await rootEval(`(()=>{const r=document.querySelector(${JSON.stringify(iframe)}).getBoundingClientRect();return {x:r.x,y:r.y}})()`);
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x+offset.x,y:point.y+offset.y},rootSession);
    if(selector==='#record'){
      const hit=await evalFrame(frame,`(()=>{const e=document.elementFromPoint(${point.x},${point.y});return {target:e?.tagName,id:e?.id,disabled:e?.disabled,html:e?.outerHTML?.slice(0,500),x:${point.x},y:${point.y}}})()`);
      const shellHit=await rootEval(`(()=>{const e=document.elementFromPoint(${point.x+offset.x},${point.y+offset.y});return {target:e?.tagName,id:e?.id}})()`);
      console.log('JOURNEY_RECORD_HIT',JSON.stringify({hit,shellHit}));
    }
    for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,x:point.x+offset.x,y:point.y+offset.y,button:'left',clickCount:1},rootSession);
  };
  const clickShell=async selector=>{const point=await rootEval(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});if(!b||b.hidden||b.disabled)throw Error('Shell control unavailable');const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,x:point.x,y:point.y,button:'left',clickCount:1},rootSession);};
  const selectStereo=async frame=>{await click(frame,'#channels','#recorder');for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40,nativeVirtualKeyCode:40},rootSession);for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13},rootSession);await waitFrame(frame,"document.querySelector('#channels').value==='2'",'trusted stereo choice');};
  const continueMicrophone=async()=>{await wait(()=>rootEval("!document.querySelector('#activation-guard').hidden&&!document.querySelector('#continue-microphone').disabled"),'workspace activation expires',300);assert.equal(await rootEval("document.querySelector('#workspace').inert"),true);assert.equal(await evalFrame(workspace.id,'navigator.userActivation.isActive'),false,'workspace activation must expire before trusted review');await clickShell('#continue-microphone');await wait(()=>rootEval("!document.querySelector('#microphone').hidden"),'protected microphone visible');await rootEval('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');assert.equal(await evalFrame(workspace.id,'navigator.userActivation.isActive'),false,'shell input must not activate the workspace');};
  await waitFrame(workspace.id,"document.querySelector('#login-form')",'login');
  await pause(700);
  await click(workspace.id,'#login-form [name=username]','#workspace');await call('Input.insertText',{text:'admin'},rootSession);
  await click(workspace.id,'#login-form [name=password]','#workspace');await call('Input.insertText',{text:'admin'},rootSession);
  await click(workspace.id,'#login-form button[type=submit]','#workspace');
  await waitFrame(workspace.id,"document.querySelector('#app-shell')&&!document.querySelector('#app-shell').classList.contains('hidden')",'signed in').catch(async e=>{console.error('LOGIN',await evalFrame(workspace.id,"({text:document.querySelector('#login-error').textContent,user:document.querySelector('[name=username]').value})"));throw e;});
  await pause(3000);
  await waitFrame(workspace.id,"document.querySelector('#file-list a.file')",'file manager');
  await click(workspace.id,'#file-list a.file[data-full-path$="single-tab.wav"]','#workspace');
  await pause(500);
  await click(workspace.id,'#global-toolbar [data-heading="Edit"] > button','#workspace');
  await waitFrame(workspace.id,"document.querySelector('[data-heading=\"Graphical Editing\"] > button')",'Graphical Editing menu');
  await click(workspace.id,'[data-heading="Graphical Editing"] > button','#workspace');
  await waitFrame(workspace.id,"document.querySelector('[data-nv-wav-editor]')",'WAV editor');
  await click(workspace.id,'#global-toolbar [data-heading="Edit"] > button','#workspace');
  await click(workspace.id,'[data-heading="Record Signal"] > button','#workspace');
  await waitFrame(workspace.id,"document.querySelector('[data-wav-action=authorize-microphone]')",'microphone controls');
  await waitFrame(workspace.id,"(()=>{const s=document.querySelector('[data-wav-field=source]');return s&&!s.disabled&&[...s.options].some(o=>o.dataset.discoveryOnly==='true')})()",'microphone source enabled and listed');
  const micIndex=await evalFrame(workspace.id,"[...document.querySelector('[data-wav-field=source]').options].findIndex(o=>o.dataset.discoveryOnly==='true')");
  await click(workspace.id,'[data-wav-field=source]','#workspace');
  for(let i=0;i<micIndex;i++)for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40,nativeVirtualKeyCode:40},rootSession);
  for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13},rootSession);
  await waitFrame(workspace.id,"(()=>{const s=document.querySelector('[data-wav-field=source]'),b=document.querySelector('[data-wav-action=authorize-microphone]');return s?.selectedOptions[0]?.dataset.discoveryOnly==='true'&&b&&!b.disabled&&!b.hidden})()",'selected microphone authorization enabled');
  await click(workspace.id,'[data-wav-action=authorize-microphone]','#workspace');
  let recorder=await wait(async()=>{for(const id of contexts.keys()){const url=await evalFrame(id,'location.href').catch(()=>'');if(/^http:\/\/nodevision-microphone-[a-f0-9]+\.localhost:[0-9]+\/session\//.test(url))return {id,url};}return null;},'embedded microphone');
  await call('Browser.setPermission',{permission:{name:'microphone'},setting:'granted',origin:shellOrigin,embeddedOrigin:new URL(recorder.url).origin});
  await continueMicrophone();
  await click(recorder.id,'#discover','#recorder');await waitFrame(recorder.id,"document.querySelector('#microphone').options.length>1",'microphone discovery');
  await click(recorder.id,'#microphone','#recorder');for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40,nativeVirtualKeyCode:40},rootSession);for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13},rootSession);
  if(outputChannels===2)await selectStereo(recorder.id);await waitFrame(recorder.id,"(()=>{const b=document.querySelector('#authorize');return b&&!b.disabled})()",'trusted authorization enabled');await click(recorder.id,'#authorize','#recorder');
  await wait(()=>rootEval("!document.querySelector('#recording-bar').hidden"),'workspace settings after authorization');
  await waitFrame(workspace.id,"!document.querySelector('[data-wav-action=start]').disabled",'workspace authorized after polling');
  await click(workspace.id,'[data-wav-field=duration]','#workspace');
  for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:'a',code:'KeyA',windowsVirtualKeyCode:65,nativeVirtualKeyCode:65,modifiers:2},rootSession);
  await call('Input.insertText',{text:'3'},rootSession);
  await click(workspace.id,'[data-wav-recording=advanced] > summary','#workspace');
  await click(workspace.id,'[data-wav-field=mode]','#workspace');for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40,nativeVirtualKeyCode:40},rootSession);for(const type of ['keyDown','keyUp'])await call('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13},rootSession);
  await click(workspace.id,'[data-wav-recording=advanced] > summary','#workspace');
  console.log('JOURNEY_OPTIONS',JSON.stringify(await evalFrame(workspace.id,"({duration:document.querySelector('[data-wav-field=duration]').value,mode:document.querySelector('[data-wav-field=mode]').value})")));
  await clickShell('#review-recording');await continueMicrophone();
  await pause(2000);
  assert.equal(await evalFrame(recorder.id,"document.querySelector('#record').disabled"),false,'visible Record should be enabled after the protected transition');
  assert.match(await evalFrame(recorder.id,"document.querySelector('#capture-status').textContent"),/Ready to record/i,'the panel must explain that Record is ready');
  const proposal=await evalFrame(recorder.id,"document.querySelector('#proposal').textContent");assert.match(proposal,/3 seconds/);assert.match(proposal,/append/i);
  console.log('JOURNEY_READY',JSON.stringify({proposal,recordDisabled:false}));
  await click(recorder.id,'#record','#recorder');await waitFrame(recorder.id,"!document.querySelector('#release').disabled",'three-second preview',400).catch(async error=>{console.error('JOURNEY_CAPTURE_DIAGNOSTIC',JSON.stringify(await evalFrame(recorder.id,"({status:document.querySelector('#capture-status')?.textContent,proposal:document.querySelector('#proposal')?.textContent,preview:document.querySelector('#preview')?.dataset.frames})").catch(()=>null)));throw error;});
  await click(recorder.id,'#release','#recorder');await waitFrame(workspace.id,"!document.querySelector('[data-wav-action=apply]').disabled",'released recording available');
  await click(workspace.id,'[data-wav-action=apply]','#workspace');await waitFrame(workspace.id,"document.querySelector('[data-wav-recording=status]')?.textContent.includes('Reviewed acquisition applied')",'recording applied');
  await click(workspace.id,'#global-toolbar [data-heading=File] > button','#workspace');
  await click(workspace.id,'[data-heading="Save File"] > button','#workspace');
  const saved=await wait(async()=>{const wav=parseWavFormat(await readFile(join(temp,'Notebook','single-tab.wav')));return wav.frames===144000?wav:null},'recorded WAV saved',400).catch(async error=>{console.error('JOURNEY_SAVE_DIAGNOSTIC',JSON.stringify(await evalFrame(workspace.id,"({text:document.body.innerText.slice(-5000),dirty:document.querySelector('[data-nv-wav-editor]')?.__nvWavApi?.isDirty(),active:window.NodevisionState?.activeEditorFilePath})")));throw error;});
  assert.equal(saved.channels,outputChannels);assert.equal(saved.rate,48000);
  let energy=0;for(let i=0;i<saved.frames;i++)energy+=Math.abs(saved.view.getInt16(saved.data.start+i*saved.align,true));assert.ok(energy>100000,'saved WAV contains non-silent samples');
  // Source channels carry different tones; their measured presence in the
  // saved bytes distinguishes real downmixing from simply copying channel 1.
  // Chromium's file-backed fake microphone can restart the one-second fixture
  // at a different phase. Correlation over the whole recording can then cancel
  // even when each interval contains the original signal at full amplitude.
  // Median 100 ms estimates keep the assertion independent of those restarts.
  const tone=(channel,frequency)=>{const window=rate/10,levels=[];for(let start=0;start+window<=saved.frames;start+=window){let cosine=0,sine=0;for(let i=0;i<window;i++){const sample=saved.view.getInt16(saved.data.start+(start+i)*saved.align+channel*2,true)/32768;cosine+=sample*Math.cos(2*Math.PI*frequency*i/rate);sine+=sample*Math.sin(2*Math.PI*frequency*i/rate);}levels.push(2*Math.hypot(cosine,sine)/window);}levels.sort((a,b)=>a-b);return levels[Math.floor(levels.length/2)];};
  const measured={left440:tone(0,440),left880:tone(0,880),...(outputChannels===2?{right440:tone(1,440),right880:tone(1,880)}:{})};
  const near=(actual,expected)=>Math.abs(actual-expected)<expected*.1;
  if(outputChannels===1){assert.ok(near(measured.left440,.15)&&near(measured.left880,.15),`mono WAV must retain both source tones at their expected mixed level: ${JSON.stringify(measured)}`);}
  else {assert.ok(near(measured.left440,.3)&&near(measured.right880,.3),`stereo WAV must retain both channels at the fixture level: ${JSON.stringify(measured)}`);assert.ok(measured.left880<measured.left440/5&&measured.right440<measured.right880/5,`stereo WAV channels must stay distinct: ${JSON.stringify(measured)}`);}
  // Reload the workspace and reopen the file via the ordinary editor controls;
  // the disk check alone does not show that the saved WAV can be reopened.
  // A completed file write can precede the editor's save completion and its
  // dirty-owner message to the enclosing shell. Wait for both before reload,
  // otherwise the shell's unsaved-work dialog blocks the DevTools command.
  await waitFrame(workspace.id,"document.querySelector('[data-nv-wav-editor]')?.__nvWavApi?.isDirty()===false",'save completion');
  await pause(500);
  console.log('JOURNEY_REOPEN reload');
  const previousContext=contexts.get(workspace.id);
  await call('Page.reload',{},rootSession);
  // Page.reload can return while the old frame tree and execution context are
  // still visible. Wait for a new execution context, not merely the same URL.
  const reopened=await wait(async()=>{const frames=await getFrames();return frames.find(f=>{const c=contexts.get(f.id);return f.url.startsWith(`${origin}/index.html?nodevisionShell=`)&&c&&(c.session!==previousContext.session||c.id!==previousContext.id);});},'reloaded workspace');
  console.log('JOURNEY_REOPEN workspace');
  await waitFrame(reopened.id,"document.querySelector('#app-shell')&&!document.querySelector('#app-shell').classList.contains('hidden')",'reopened session');
  // File-list and app-shell exist before the default file viewer finishes
  // restoring its initial selection. Wait for the viewer to settle before
  // selecting the saved file, or that restoration can replace our selection.
  await waitFrame(reopened.id,"document.body.innerText.includes('File Viewer')",'reopened file viewer initialization');
  await pause(500);
  await waitFrame(reopened.id,"document.querySelector('#file-list a.file[data-full-path$=\"single-tab.wav\"]')",'saved WAV in file manager');
  await click(reopened.id,'#file-list a.file[data-full-path$="single-tab.wav"]','#workspace');
  await pause(500); await click(reopened.id,'#global-toolbar [data-heading="Edit"] > button','#workspace');
  await waitFrame(reopened.id,"document.querySelector('[data-heading=\"Graphical Editing\"] > button')",'reopen graphical editing');
  await click(reopened.id,'[data-heading="Graphical Editing"] > button','#workspace');
  await waitFrame(reopened.id,"(()=>{const p=document.querySelector('[data-nv-wav-editor]'),a=p?.querySelector('audio');return p?.__nvWavApi?.canSave()&&a&&Number.isFinite(a.duration)&&Math.abs(a.duration-3)<.01})()",'reopened three-second WAV').catch(async error=>{console.error('JOURNEY_REOPEN_DIAGNOSTIC',JSON.stringify(await evalFrame(reopened.id,"(()=>{const p=document.querySelector('[data-nv-wav-editor]'),a=p?.querySelector('audio');return {text:document.body.innerText.slice(-5000),canSave:p?.__nvWavApi?.canSave(),duration:a?.duration,readyState:a?.readyState,error:a?.error?.message}})()").catch(()=>null)));throw error;});
  assert.equal(await evalFrame(reopened.id,"document.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty()"),false,'reopened WAV has no unsaved edit');
  await click(reopened.id,'#global-toolbar [data-heading="View"] > button','#workspace');
  await waitFrame(reopened.id,"document.querySelector('[data-heading=\"Play Signal\"] > button')",'Play Signal for recorded WAV');
  await click(reopened.id,'[data-heading="Play Signal"] > button','#workspace');
  await waitFrame(reopened.id,"document.querySelector('#sub-toolbar [data-wav-play-action=play]')",'recorded WAV playback controls');
  await click(reopened.id,'#sub-toolbar [data-wav-play-action=play]','#workspace');
  await waitFrame(reopened.id,"document.querySelector('#sub-toolbar [data-wav-playback=status]')?.textContent==='Playing.'",'recorded WAV playback');
  await waitFrame(reopened.id,"[...document.querySelectorAll('[data-nv-wav-editor] audio')].some(audio=>!audio.paused&&audio.currentTime>.15)",'recorded WAV playback advances');
  await click(reopened.id,'#sub-toolbar [data-wav-play-action=stop]','#workspace');
  assert.equal(await evalFrame(reopened.id,"document.querySelector('[data-nv-wav-editor]').__nvWavApi.isDirty()"),false,'playback does not dirty the recorded WAV');
  console.log('NV_P2B_VISIBLE_JOURNEY '+JSON.stringify({seconds:3,mode:'append',channels:saved.channels,sampleRate:saved.rate,frames:saved.frames,recordEnabled:true,released:true,applied:true,saved:true,reopened:true,played:true,measured}));

} finally {ws?.close();await stopBrowser(browser);await stopBrowser(server);await rm(temp,{recursive:true,force:true,maxRetries:8,retryDelay:200});}

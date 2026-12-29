// Run the IoT lifecycle through the real application server with a disposable runtime root.
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { stopBrowser } from './r1/stop-browser.mjs';
import { startTestBrowser } from './r1/start-browser.mjs';

const root = path.resolve(import.meta.dirname, '..');
const layoutBrowser=process.argv.includes('--arduino-layout-associations') || process.argv.includes('--arduino-layout-restart');
const dropdownBrowser=process.argv.includes('--arduino-dropdown') || process.argv.includes('--arduino-dropdown-small');
const transferBrowser=process.argv.includes('--arduino-transfer');
const recursiveBrowser=process.argv.includes('--arduino-v4');
const serialLong=process.argv.includes('--arduino-serial-long-session');
const serialCompile=process.argv.includes('--arduino-serial-compile');
const serialRealCli=process.argv.includes('--arduino-serial-real-cli') || serialLong || serialCompile;
const serialSim=process.argv.includes('--arduino-serial-simulated') || serialRealCli;
const serialBrowser=process.argv.includes('--arduino-serial-review') || serialSim;
const boardManagerBrowser=process.argv.includes('--arduino-board-manager');
const compileBrowser=process.argv.includes('--arduino-compile') || process.argv.includes('--arduino-flash-review') || process.argv.includes('--arduino-compile-errors');
const migrationBrowser=process.argv.includes('--arduino-v4-migrate');
// Chromium's DevTools pipe avoids a second loopback listener/WebSocket during
// startup. Keep the port transport available for diagnosing browser failures.
const pipeTransport=process.env.NODEVISION_CHROMIUM_TRANSPORT === 'pipe';
const applicationRoot = process.env.NODEVISION_IOT_APPLICATION_ROOT || path.join(root, 'ApplicationSystem');
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-iot-app-'));
process.env.NODEVISION_ROOT = temporary;
let server, browser, socket, app;
try {
  await fs.mkdir(path.join(temporary, 'Notebook'));
  if (process.argv.includes('--arduino-workspace') || process.argv.includes('--arduino-logic-menu') || layoutBrowser) await fs.copyFile(path.join(root,'scripts/fixtures/arduino-acceptance/OutputPage/OutputPage.ino'),path.join(temporary,'Notebook/OutputPage.ino'));
  if (process.argv.includes('--arduino-switch')) {
    const fixture=await fs.readFile(path.join(root,'scripts/fixtures/arduino-acceptance/OutputPage/OutputPage.ino'),'utf8');
    await fs.writeFile(path.join(temporary,'Notebook/OutputPage.ino'),fixture);
    await fs.writeFile(path.join(temporary,'Notebook/SecondPage.ino'),fixture.replace('Output page','Second page'));
    await fs.writeFile(path.join(temporary,'Notebook/ordinary.html'),'<!doctype html><title>Ordinary</title><p>Ordinary page</p>');
  }
  // Exercise ordinary package discovery while keeping the browser runtime disposable.
  if ((compileBrowser || serialBrowser) && (process.argv.includes('--arduino-default-toolchain') || serialCompile)) {
    await fs.mkdir(path.join(temporary, 'node_modules', '.cache'), {recursive:true});
    await fs.symlink(path.join(root, 'node_modules', '.cache', 'nv-arduino'), path.join(temporary, 'node_modules', '.cache', 'nv-arduino'));
    delete process.env.NODEVISION_ARDUINO_DATA_DIR;
    delete process.env.ARDUINO_DIRECTORIES_DATA;
  }
  const { default:createApp } = await import(pathToFileURL(path.join(applicationRoot, 'server.mjs')).href);
  let arduinoServices;const serialProcesses=[];
  if(serialSim){
    let cli,env;
    if(serialRealCli){
      const data=path.join(temporary,'serial-data'),tools=path.join(data,'packages/builtin/tools'),builtin=path.join(os.homedir(),'.arduino15/packages/builtin/tools'),cache=path.join(root,'node_modules/.cache/nv-arduino/data');
      await fs.mkdir(path.join(tools,'serial-monitor/0.15.0'),{recursive:true});
      for(const name of await fs.readdir(builtin))if(name!=='serial-monitor')await fs.symlink(path.join(builtin,name),path.join(tools,name));
      const monitor=path.join(tools,'serial-monitor/0.15.0/serial-monitor');await fs.copyFile(path.join(root,'scripts/fixtures/arduino-serial/fake-pluggable-monitor.mjs'),monitor);await fs.chmod(monitor,0o755);
      for(const name of ['esp32','arduino'])await fs.symlink(path.join(cache,'packages',name),path.join(data,'packages',name));
      for(const name of ['package_index.json','package_esp32_index.json','library_index.json'])await fs.symlink(path.join(cache,name),path.join(data,name));
      cli=path.join(root,'ApplicationSystem/bin/arduino-cli');env={...process.env,ARDUINO_DIRECTORIES_DATA:data,ARDUINO_DIRECTORIES_DOWNLOADS:path.join(temporary,'serial-downloads'),ARDUINO_DIRECTORIES_USER:path.join(temporary,'serial-sketchbook')};
    }else{
      cli=path.join(temporary,'fake-arduino-cli');env={...process.env,NV_SERIAL_TEST_LOG:path.join(temporary,'serial-process.log')};
      await fs.writeFile(cli,`#!/usr/bin/env node\nconst fs=require('fs');const log=process.env.NV_SERIAL_TEST_LOG;fs.appendFileSync(log,'start\\n');process.stdout.write('Nodevision ');setTimeout(()=>process.stdout.write('heartbeat\\r\\n'),900);setTimeout(()=>process.stdout.write(Array.from({length:70},(_,i)=>'simulated line '+i+'\\n').join('')),1100);setInterval(()=>process.stdout.write('Nodevision heartbeat\\n'),1200);process.stdin.on('data',v=>process.stdout.write('received:'+v));process.on('SIGTERM',()=>{fs.appendFileSync(log,'stop\\n');process.exit(0)});\n`,{mode:0o755});
    }
    arduinoServices={listPorts:async()=>[{port:'/dev/nv-simulated',vendorId:'10c4',productId:'ea60',manufacturer:'Simulated CP210x',serialNumber:'test-1'}],loadSerialDependencies:async()=>{const e=Error('Native serial not installed');e.code='SERIALPORT_UNAVAILABLE';throw e;},resolveSerialConfig:async()=>({cli,env}),spawnSerialProcess:(...args)=>{const child=spawn(...args);serialProcesses.push(child);return child;},serialStartupGraceMs:serialRealCli?2000:100};
  }
  app = await createApp({ runtimeRoot:temporary, applicationSystemRoot:applicationRoot, nodeModulesDir:path.join(root, 'ApplicationSystem/node_modules'), host:'127.0.0.1', port:0, arduinoServices });
  server = http.createServer(app);
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const started=await startTestBrowser({profileRoot:path.join(temporary,'browser'),pipeTransport,singleProcess:process.env.NODEVISION_TEST_CHROMIUM_SINGLE_PROCESS==='1',defaultTimeout:(process.argv.includes('--arduino-project-e') || process.argv.includes('--arduino-numeric')) ? 360000 : 180000});
  ({browser,socket}=started);
  const {call,target}=started;
  const { sessionId } = await call('Target.attachToTarget', { targetId:target.targetId, flatten:true });
  await call('Runtime.enable', {}, sessionId); await call('Page.enable', {}, sessionId);
  const workspaceSize = process.argv.find(arg=>/^--arduino-size-(1366x768|1440x900|1536x1024|1920x1080)$/.test(arg))?.slice('--arduino-size-'.length)?.split('x').map(Number);
  if (process.argv.includes('--arduino-workspace') || process.argv.includes('--arduino-logic-menu') || process.argv.includes('--arduino-switch') || layoutBrowser || migrationBrowser || recursiveBrowser || transferBrowser || dropdownBrowser || process.argv.includes('--arduino-project-d') || process.argv.includes('--arduino-blockly') || process.argv.includes('--arduino-procedural') || process.argv.includes('--arduino-blink') || process.argv.includes('--arduino-inspector') || process.argv.includes('--arduino-wifi-construct') || process.argv.includes('--arduino-project-e') || process.argv.includes('--arduino-numeric')) await call('Emulation.setDeviceMetricsOverride', { width:workspaceSize?.[0] || (process.argv.includes('--arduino-dropdown-small')?900:process.argv.includes('--arduino-workspace-small')?1280:1600), height:workspaceSize?.[1] || (process.argv.includes('--arduino-dropdown-small')?700:process.argv.includes('--arduino-workspace-small')?800:1000), deviceScaleFactor:1, mobile:false }, sessionId);
  await call('Page.navigate', { url:`http://127.0.0.1:${server.address().port}/` }, sessionId);
  for (let i = 0; i < 200; i++) {
    const state = await call('Runtime.evaluate', { expression:"location.origin !== 'null' && document.readyState === 'complete'", returnByValue:true }, sessionId);
    if (state.result?.value) break;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  const browserScript = process.argv.includes('--arduino-switch') ? './arduino-switch-production-browser.mjs' : layoutBrowser ? './arduino-layout-associations-browser.mjs' : process.argv.includes('--arduino-logic-menu') ? './arduino-logic-menu-production-browser.mjs' : process.argv.includes('--arduino-workspace') ? './arduino-workspace-production-browser.mjs' : process.argv.includes('--arduino-form') ? './arduino-form-production-browser.mjs' : process.argv.includes('--arduino-dynamic-page') ? './arduino-dynamic-page-production-browser.mjs' : process.argv.includes('--arduino-recovery') ? './arduino-recovery-production-browser.mjs' : boardManagerBrowser ? './arduino-board-manager-production-browser.mjs' : serialSim ? './arduino-serial-simulated-production-browser.mjs' : serialBrowser ? './arduino-serial-production-browser.mjs' : compileBrowser ? './arduino-compile-production-browser.mjs' : migrationBrowser ? './arduino-v4-migration-browser.mjs' : recursiveBrowser ? './arduino-v4-production-browser.mjs' : transferBrowser ? './arduino-transfer-production-browser.mjs' : dropdownBrowser ? './arduino-dropdown-production-browser.mjs' : process.argv.includes('--arduino-numeric') ? './arduino-numeric-production-browser.mjs' : process.argv.includes('--arduino-project-e') ? './arduino-project-e-browser.mjs' : process.argv.includes('--arduino-wifi-construct') ? './arduino-wifi-construction-browser.mjs' : process.argv.includes('--arduino-inspector') ? './arduino-inspector-production-browser.mjs' : process.argv.includes('--arduino-blink') ? './arduino-blink-production-browser.mjs' : process.argv.includes('--arduino-procedural') ? './arduino-procedural-production-browser.mjs' : process.argv.includes('--arduino-blockly') ? './arduino-blockly-production-browser.mjs' : process.argv.includes('--arduino-project-d') ? './arduino-project-d-browser.mjs' : process.argv.includes('--arduino-insert') ? './arduino-insert-production-browser.mjs' : process.argv.includes('--arduino-led') ? './arduino-led-production-browser.mjs' : process.argv.includes('--arduino-panels') ? './arduino-panels-production-browser.mjs' : process.argv.includes('--arduino-sharing') ? './arduino-sharing-production-browser.mjs' : process.argv.includes('--arduino-web') ? './arduino-web-production-browser.mjs' : './iot-production-browser.mjs';
  let expression = await fs.readFile(new URL(browserScript, import.meta.url), 'utf8');
  if(workspaceSize) expression=`window.__nvWorkspaceScreenName=${JSON.stringify('workspace-'+workspaceSize.join('-'))};\n`+expression;
  if (process.argv.includes('--arduino-dynamic-page') || process.argv.includes('--arduino-form')) expression=`window.__nvDynamicFixture=${JSON.stringify(await fs.readFile(path.join(root,'scripts/fixtures/arduino-acceptance/DynamicStatus/DynamicStatus.ino'),'utf8'))};\n`+expression;
  if (compileBrowser) expression=`window.__nvCompileError = ${JSON.stringify(process.argv.includes('--arduino-compile-errors'))}; window.__nvFlashReview = ${JSON.stringify(process.argv.includes('--arduino-flash-review'))}; window.__nvExpectedCore = ${JSON.stringify(process.env.NODEVISION_TEST_ARDUINO_CORE || '2.0.17')}; window.__nvHeartbeatSource = ${JSON.stringify(await fs.readFile(path.join(root,'scripts/fixtures/arduino-acceptance/SerialHeartbeat/SerialHeartbeat.ino'),'utf8'))};\n`+expression;
  if (serialCompile) expression=`window.__nvSimCompile=true;window.__nvHeartbeatSource=${JSON.stringify(await fs.readFile(path.join(root,'scripts/fixtures/arduino-acceptance/SerialHeartbeat/SerialHeartbeat.ino'),'utf8'))};\n`+expression;
  if (transferBrowser) expression=`window.__nvTransferScale = ${JSON.stringify(Number(process.env.NODEVISION_TRANSFER_SCALE || 1))}; window.__nvLayoutOnly = ${JSON.stringify(process.env.NODEVISION_LAYOUT_ONLY === '1')}; window.__nvForceNoopInsert = ${JSON.stringify(process.env.NODEVISION_FORCE_NOOP_INSERT === '1')}; window.__nvTransferSource = ${JSON.stringify(await fs.readFile(path.join(root,'artifacts/blockly/project-d.ino'),'utf8'))};\n`+expression;
  if (recursiveBrowser) expression=`window.__nvStackScenario = ${JSON.stringify(process.env.NODEVISION_V4_STACK==='1')}; window.__nvRecursiveSource = ${JSON.stringify(await fs.readFile(path.join(root,'artifacts/blockly/project-d.ino'),'utf8'))};\n`+expression;
  if (migrationBrowser) {
    const files=['artifacts/blockly/project-d.ino','artifacts/project-e/project-e.ino','artifacts/project-f/project-f.ino'];
    expression=`window.__nvMigrationSources = ${JSON.stringify(await Promise.all(files.map(file=>fs.readFile(path.join(root,file),'utf8'))))};\n`+expression;
  }
  if(dropdownBrowser) expression=`window.__nvSmallDropdown = ${process.argv.includes('--arduino-dropdown-small')};\n`+expression;
  if (process.argv.includes('--arduino-numeric')) {
    const source=await fs.readFile(path.join(root,'artifacts/project-e/project-e.ino'),'utf8');
    expression=`window.__nvNumericSource = ${JSON.stringify(source)};\n`+expression;
  }
  if (process.argv.includes('--arduino-blockly')) {
    const oldGraph = await fs.readFile(path.join(root, 'scripts/fixtures/arduino-acceptance/ProjectD/sketch.ino'), 'utf8');
    expression = `window.__nvOldGraphSource = ${JSON.stringify(oldGraph)};\n` + expression;
  }
  if (process.argv.includes('--arduino-procedural')) {
    const fixture = await fs.readFile(path.join(root, 'scripts/fixtures/arduino-acceptance/WiFiConnection/WiFiConnection.ino'), 'utf8');
    expression = `window.__nvWiFiFixture = ${JSON.stringify(fixture)};\n` + expression;
  }
  let completed = false, reviewTargetSession = null;
  const pendingResult = call('Runtime.evaluate', { expression, awaitPromise:true, returnByValue:true, userGesture:true }, sessionId);
  pendingResult.finally(() => { completed = true; }).catch(() => {});
  let lastLayoutStage = '';
  for (let i = 0; i < 10000 && !completed; i++) {
    if (layoutBrowser && i % 40 === 0) {
      const stage = (await call('Runtime.evaluate', {expression:'window.__nvLayoutStage || "starting"',returnByValue:true},sessionId)).result?.value;
      if (stage !== lastLayoutStage) { console.log('Layout check:', stage); lastLayoutStage = stage; }
    }
    if (process.argv.includes('--arduino-workspace') || process.argv.includes('--arduino-logic-menu') || process.argv.includes('--arduino-switch') || transferBrowser || dropdownBrowser || process.argv.includes('--arduino-project-d') || process.argv.includes('--arduino-blockly') || process.argv.includes('--arduino-procedural') || process.argv.includes('--arduino-blink') || process.argv.includes('--arduino-inspector') || process.argv.includes('--arduino-wifi-construct') || process.argv.includes('--arduino-project-e') || process.argv.includes('--arduino-numeric')) {
      const requested = await call('Runtime.evaluate', { expression:'window.__nvIotCaptureRequest || null', returnByValue:true }, sessionId);
      if (/^[a-z0-9-]+$/.test(requested.result?.value || '')) {
        const directory = path.join(root, (process.argv.includes('--arduino-workspace') || process.argv.includes('--arduino-logic-menu') || process.argv.includes('--arduino-switch')) ? 'artifacts/arduino-workspace' : process.argv.includes('--arduino-numeric') ? 'artifacts/project-f' : dropdownBrowser || process.argv.includes('--arduino-project-e') ? 'artifacts/project-e' : process.argv.includes('--arduino-procedural') || process.argv.includes('--arduino-blink') || process.argv.includes('--arduino-inspector') || process.argv.includes('--arduino-wifi-construct') ? 'artifacts/arduino-procedural' : transferBrowser || process.argv.includes('--arduino-blockly') ? 'artifacts/blockly' : 'scripts/fixtures/arduino-acceptance/ProjectD/screenshots');
        await fs.mkdir(directory, { recursive:true });
        const shot = await call('Page.captureScreenshot', { format:'png' }, sessionId);
        await fs.writeFile(path.join(directory, requested.result.value + '.png'), Buffer.from(shot.data, 'base64'));
        await call('Runtime.evaluate', { expression:`window.__nvIotCaptureComplete = ${JSON.stringify(requested.result.value)}; window.__nvIotCaptureRequest = null` }, sessionId);
      }
    }
    if (compileBrowser || serialBrowser) {
      const inspection=await call('Runtime.evaluate',{expression:'window.__nvReviewInspectRequest || false',returnByValue:true},sessionId);
      if(inspection.result?.value) {
        const targets=(await call('Target.getTargets')).targetInfos;
        const review=targets.find(item=>item.type==='page' && /^http:\/\/nodevision-instrument-[a-f0-9]{32}\.localhost:/.test(item.url || ''));
        if(review) {
          if(!reviewTargetSession) reviewTargetSession=(await call('Target.attachToTarget',{targetId:review.targetId,flatten:true})).sessionId;
          const info=await call('Runtime.evaluate',{expression:`({title:document.title,details:document.querySelector('#details')?.textContent || document.querySelector('#device')?.textContent,identify:!!document.querySelector('#identify'),uploadDisabled:document.querySelector('#upload')?.disabled,connectDisabled:document.querySelector('#connect')?.disabled})`,returnByValue:true},reviewTargetSession);
          if(info.result?.value?.details?.includes('/dev/ttyUSB0')) await call('Runtime.evaluate',{expression:`window.__nvReviewInspectResult=${JSON.stringify(info.result.value)}; window.__nvReviewInspectRequest=false;`},sessionId);
        }
      }
    }
    if(serialSim){
      const request=await call('Runtime.evaluate',{expression:'window.__nvSerialSimRequest || false',returnByValue:true},sessionId);
      if(request.result?.value){
        const review=(await call('Target.getTargets')).targetInfos.find(item=>item.type==='page' && /^http:\/\/nodevision-instrument-[a-f0-9]{32}\.localhost:/.test(item.url || ''));
        if(review){
          const reviewSession=(await call('Target.attachToTarget',{targetId:review.targetId,flatten:true})).sessionId;
          await call('Page.bringToFront',{},reviewSession);
          const evaluate=async expression=>(await call('Runtime.evaluate',{expression,returnByValue:true},reviewSession)).result?.value;
          const wait=async(expression,label)=>{for(let n=0;n<300;n++){const value=await evaluate(expression);if(value)return value;await new Promise(resolve=>setTimeout(resolve,50));}throw Error(`Serial simulation timed out: ${label}`);};
          const click=async selector=>{const position=await wait(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el||el.disabled)return null;const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`,selector);for(const type of ['mouseMoved','mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,...position,...(type==='mouseMoved'?{}:{button:'left',clickCount:1})},reviewSession);};
          await wait("document.querySelector('#device')?.textContent.includes('/dev/nv-simulated') && !document.querySelector('#connect')?.disabled",'review');
          await click('#connect');await wait("document.querySelector('#connection-state')?.textContent==='Connected'",'connection');
          if(serialCompile){
            await call('Page.bringToFront',{},sessionId);
            const parentEvaluate=async expression=>(await call('Runtime.evaluate',{expression,returnByValue:true},sessionId)).result?.value;
            const parentWait=async(expression,label)=>{for(let n=0;n<2400;n++){const value=await parentEvaluate(expression);if(value)return value;await new Promise(resolve=>setTimeout(resolve,100));}throw Error(`Serial compilation timed out: ${label}`);};
            await parentEvaluate("[...document.querySelectorAll('button.toolbar-main-button')].find(x=>x.textContent.trim()==='Run').click();true");
            await parentWait("(()=>{const b=[...document.querySelectorAll('.toolbar-button--dropdown-item')].find(x=>x.dataset.heading==='Compile')?.querySelector('button:not(:disabled)');if(!b)return false;b.click();return true})()",'Run Compile');
            await parentWait("document.querySelector('[data-nv-arduino-run] [role=status]')?.textContent.startsWith('Compilation successful.')",'compile while monitoring');
            await parentEvaluate("[...document.querySelectorAll('[data-nv-arduino-run] button')].find(x=>x.textContent==='Close').click();true");
            await call('Page.bringToFront',{},reviewSession);
            if(!await evaluate("document.querySelector('#connection-state')?.textContent==='Connected'"))throw Error('Compiling interrupted the serial monitor.');
          }
          if(serialLong){
            await call('Runtime.evaluate',{expression:"window.__nvOriginalFetch=window.fetch;window.fetch=(url,options)=>String(url).includes('/serial-reviews/')&&String(url).endsWith('/heartbeat')?Promise.resolve(new Response('{\"state\":\"connected\"}',{status:200,headers:{'Content-Type':'application/json'}})):window.__nvOriginalFetch(url,options);true",returnByValue:true},sessionId);
            await new Promise(resolve=>setTimeout(resolve,17000));
            if(!await evaluate("document.querySelector('#connection-state')?.textContent==='Connected' && document.querySelector('#output')?.textContent.includes('Nodevision heartbeat')"))throw Error('The authenticated live lease did not keep the monitor active.');
            await call('Runtime.evaluate',{expression:'window.fetch=window.__nvOriginalFetch;true',returnByValue:true},sessionId);
          }
          await wait("document.querySelector('#output')?.textContent.includes('Nodevision ')",'partial stream');
          await wait("document.querySelector('#output')?.textContent.includes('Nodevision heartbeat')",'heartbeat');
          await wait("(document.querySelector('#output')?.textContent.match(/Nodevision heartbeat/g)||[]).length>=2",'continuous heartbeat');
          await wait("(()=>{const el=document.querySelector('#output');return el.scrollHeight>el.clientHeight && el.scrollTop+el.clientHeight>=el.scrollHeight-2})()",'auto-scroll');
          if(!await evaluate("document.querySelector('#backend').textContent.includes('Arduino CLI')"))throw Error('CLI fallback was not selected.');
          await click('#timestamps');await wait("document.querySelector('#output')?.textContent.startsWith('Nodevision')",'timestamp toggle');
          await click('#scroll');if(await evaluate("document.querySelector('#scroll').checked"))throw Error('Auto-scroll did not turn off.');await evaluate("document.querySelector('#output').scrollTop=0;true");
          await evaluate("document.querySelector('#message').value='hello';document.querySelector('#ending').value='crlf';true");await click('#send');await wait("document.querySelector('#output')?.textContent.includes('received:hello')",'serial send');
          if(await evaluate("document.querySelector('#output').scrollTop!==0"))throw Error('Output scrolled while auto-scroll was disabled.');
          await click('#clear');if(await evaluate("document.querySelector('#output').textContent.length"))throw Error('Clear did not empty serial output.');
          await click('#disconnect');await wait("document.querySelector('#connection-state').textContent==='Disconnected'",'disconnect');
          await click('#connect');await wait("document.querySelector('#connection-state').textContent==='Connected'",'reconnect');
          await call('Target.closeTarget',{targetId:review.targetId});
          for(let n=0;n<100 && serialProcesses.some(child=>child.exitCode===null && child.signalCode===null);n++)await new Promise(resolve=>setTimeout(resolve,50));
          if(serialProcesses.length!==2 || serialProcesses.some(child=>child.exitCode===null && child.signalCode===null))throw Error('Closing the review did not release both monitor processes.');
          await call('Runtime.evaluate',{expression:'window.__nvSerialSimResult=true;window.__nvSerialSimRequest=false;',returnByValue:true},sessionId);
        }
      }
    }
    const mouseRequest = await call('Runtime.evaluate', { expression:'window.__nvBlocklyMouseRequest || null', returnByValue:true }, sessionId);
    if (mouseRequest.result?.value) {
      const { sequence, x, y, tx = x, ty = y } = mouseRequest.result.value;
      await call('Input.dispatchMouseEvent', { type:'mouseMoved', x, y }, sessionId);
      await call('Input.dispatchMouseEvent', { type:'mousePressed', x, y, button:'left', clickCount:1 }, sessionId);
      for (let step = 1; step <= 8; step++) await call('Input.dispatchMouseEvent', { type:'mouseMoved', x:x+(tx-x)*step/8, y:y+(ty-y)*step/8, button:'left', buttons:1 }, sessionId);
      // Blockly updates its insertion preview on animation frames; releasing
      // in the same CDP burst can precede the last preview at high zoom.
      if (x!==tx || y!==ty) await new Promise(resolve=>setTimeout(resolve,50));
      if (transferBrowser && process.env.NODEVISION_TRANSFER_DEBUG === '1' && sequence === 2) {
        const details = await call('Runtime.evaluate', { expression:`(() => { const ws=document.querySelector('[aria-label="Blockly workspace"]')?.__nvBlocklyWorkspace; const pos=c=>c && ({x:c.x,y:c.y,check:c.getCheck(),connected:c.isConnected()}); return {scale:ws?.scale, dragging:ws?.isDragging(), scrollX:ws?.scrollX, scrollY:ws?.scrollY, devicePixelRatio, blocks:ws?.getAllBlocks(false).filter(b=>['nv_proc_digital_write','nv_variable_changed'].includes(b.type)).map(b=>({type:b.type,position:b.getRelativeToSurfaceXY(),rect:b.getSvgRoot()?.getBoundingClientRect().toJSON(),prev:pos(b.previousConnection),input:pos(b.getInput('DO')?.connection)})), markers:ws?.getAllBlocks(false).filter(b=>b.isInsertionMarker?.()).map(b=>({type:b.type,position:b.getRelativeToSurfaceXY(),rect:b.getSvgRoot()?.getBoundingClientRect().toJSON()}))}; })()`, returnByValue:true }, sessionId);
        await call('Runtime.evaluate', { expression:`window.__nvTransferDragState=${JSON.stringify(details.result?.value)}` }, sessionId);
        const shot = await call('Page.captureScreenshot', { format:'png' }, sessionId);
        await fs.writeFile(path.join(root, 'artifacts/blockly/transfer-active-zoom.png'), Buffer.from(shot.data, 'base64'));
      }
      await call('Input.dispatchMouseEvent', { type:'mouseReleased', x:tx, y:ty, button:'left', clickCount:1 }, sessionId);
      await call('Runtime.evaluate', { expression:`window.__nvBlocklyMouseComplete = ${sequence}; window.__nvBlocklyMouseRequest = null` }, sessionId);
    }
    const caretRequest=await call('Runtime.evaluate',{expression:'window.__nvCaretRequest || null',returnByValue:true},sessionId);
    if(caretRequest.result?.value) {
      const {sequence,kind,x,y,tx,ty,text:value,key,modifiers=0}=caretRequest.result.value;
      if(kind==='click') {
        await call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y},sessionId);
        await call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1},sessionId);
        await call('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1},sessionId);
      } else if(kind==='drag') {
        await call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y},sessionId);
        await call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1},sessionId);
        await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:tx,y:ty,button:'left',buttons:1},sessionId);
        await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:tx,y:ty,button:'left',clickCount:1},sessionId);
      } else if(kind==='text') await call('Input.insertText',{text:value},sessionId);
      else if(kind==='key') {
        const code=key==='Backspace'?'Backspace':key==='Delete'?'Delete':key==='z'?'KeyZ':key==='y'?'KeyY':key;
        const windowsVirtualKeyCode=key==='Backspace'?8:key==='Delete'?46:key==='Enter'?13:key==='z'?90:key==='y'?89:0;
        await call('Input.dispatchKeyEvent',{type:'keyDown',key,code,modifiers,windowsVirtualKeyCode,nativeVirtualKeyCode:windowsVirtualKeyCode,...(key==='Enter'?{text:'\r',unmodifiedText:'\r'}:{})},sessionId);
        await call('Input.dispatchKeyEvent',{type:'keyUp',key,code,modifiers,windowsVirtualKeyCode,nativeVirtualKeyCode:windowsVirtualKeyCode},sessionId);
      }
      await call('Runtime.evaluate',{expression:`window.__nvCaretComplete=${sequence};window.__nvCaretRequest=null`},sessionId);
    }
    const wheelRequest=await call('Runtime.evaluate',{expression:'window.__nvBlocklyWheelRequest || null',returnByValue:true},sessionId);
    if(wheelRequest.result?.value) {
      const {sequence,x,y,deltaY}=wheelRequest.result.value;
      await call('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY},sessionId);
      await call('Runtime.evaluate',{expression:`window.__nvBlocklyWheelComplete = ${sequence}; window.__nvBlocklyWheelRequest = null`},sessionId);
    }
    const keyRequest = await call('Runtime.evaluate', { expression:'window.__nvBlocklyKeyRequest || null', returnByValue:true }, sessionId);
    if (keyRequest.result?.value) {
      const { sequence, redo } = keyRequest.result.value, modifiers = redo ? 10 : 2;
      await call('Input.dispatchKeyEvent', { type:'keyDown', key:'z', code:'KeyZ', windowsVirtualKeyCode:90, nativeVirtualKeyCode:90, modifiers }, sessionId);
      await call('Input.dispatchKeyEvent', { type:'keyUp', key:'z', code:'KeyZ', windowsVirtualKeyCode:90, nativeVirtualKeyCode:90, modifiers }, sessionId);
      await call('Runtime.evaluate', { expression:`window.__nvBlocklyKeyComplete = ${sequence}; window.__nvBlocklyKeyRequest = null` }, sessionId);
    }
    const textRequest = await call('Runtime.evaluate', { expression:'window.__nvBlocklyTextRequest || null', returnByValue:true }, sessionId);
    if (textRequest.result?.value) {
      const { sequence, value } = textRequest.result.value;
      await call('Input.dispatchKeyEvent', { type:'keyDown', key:'a', code:'KeyA', windowsVirtualKeyCode:65, nativeVirtualKeyCode:65, modifiers:2 }, sessionId);
      await call('Input.dispatchKeyEvent', { type:'keyUp', key:'a', code:'KeyA', windowsVirtualKeyCode:65, nativeVirtualKeyCode:65, modifiers:2 }, sessionId);
      await call('Input.insertText', { text:value }, sessionId);
      await call('Input.dispatchKeyEvent', { type:'keyDown', key:'Enter', code:'Enter', windowsVirtualKeyCode:13, nativeVirtualKeyCode:13 }, sessionId);
      await call('Input.dispatchKeyEvent', { type:'keyUp', key:'Enter', code:'Enter', windowsVirtualKeyCode:13, nativeVirtualKeyCode:13 }, sessionId);
      await call('Runtime.evaluate', { expression:`window.__nvBlocklyTextComplete = ${sequence}; window.__nvBlocklyTextRequest = null` }, sessionId);
    }
    const check = await call('Runtime.evaluate', { expression:`(() => { const id=window.__nvIotDragRequest; if(!id || window.__nvIotDragComplete)return null; const el=document.querySelector('[data-block-id="'+id+'"] strong'); if(!el)return null; const r=el.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`, returnByValue:true }, sessionId);
    if (check.result?.value) {
      const { x, y } = check.result.value;
      await call('Input.dispatchMouseEvent', { type:'mouseMoved', x, y }, sessionId);
      await call('Input.dispatchMouseEvent', { type:'mousePressed', x, y, button:'left', clickCount:1 }, sessionId);
      await call('Input.dispatchMouseEvent', { type:'mouseMoved', x:x+70, y:y+20, button:'left', buttons:1 }, sessionId);
      await call('Input.dispatchMouseEvent', { type:'mouseReleased', x:x+70, y:y+20, button:'left', clickCount:1 }, sessionId);
      await call('Runtime.evaluate', { expression:'window.__nvIotDragComplete = true' }, sessionId);
    }
    const requestedPort = await call('Runtime.evaluate', { expression:`(() => { const r=window.__nvIotPortDragRequest; if(!r || window.__nvIotPortDragComplete===r.sequence)return null; const out=document.querySelector('[data-block-id="'+r.from+'"] button[data-direction="out"][data-port="'+r.out+'"]'), input=document.querySelector('[data-block-id="'+r.to+'"] button[data-direction="in"][data-port="'+r.input+'"]'); if(!out||!input)return null; const a=out.getBoundingClientRect(),b=input.getBoundingClientRect(); return {sequence:r.sequence,x:a.x+a.width/2,y:a.y+a.height/2,tx:b.x+b.width/2,ty:b.y+b.height/2}; })()`, returnByValue:true }, sessionId);
    if (requestedPort.result?.value) {
      const { sequence, x, y, tx, ty } = requestedPort.result.value;
      await call('Input.dispatchMouseEvent', { type:'mouseMoved', x, y }, sessionId);
      await call('Input.dispatchMouseEvent', { type:'mousePressed', x, y, button:'left', clickCount:1 }, sessionId);
      await call('Input.dispatchMouseEvent', { type:'mouseMoved', x:tx, y:ty, button:'left', buttons:1 }, sessionId);
      await call('Input.dispatchMouseEvent', { type:'mouseReleased', x:tx, y:ty, button:'left', clickCount:1 }, sessionId);
      await call('Runtime.evaluate', { expression:`window.__nvIotPortDragComplete = ${sequence}; window.__nvIotPortDragRequest = null` }, sessionId);
    }
    const ports = await call('Runtime.evaluate', { expression:`(() => { if(!window.__nvIotConnectRequest || window.__nvIotConnectComplete)return null; const out=document.querySelector('button[data-direction="out"][data-port="exec"]'), input=document.querySelector('button[data-direction="in"][data-port="exec"]'); if(!out||!input)return null; const a=out.getBoundingClientRect(), b=input.getBoundingClientRect(); return {x:a.x+a.width/2,y:a.y+a.height/2,tx:b.x+b.width/2,ty:b.y+b.height/2}; })()`, returnByValue:true }, sessionId);
    if (ports.result?.value) {
      const { x, y, tx, ty } = ports.result.value;
      await call('Input.dispatchMouseEvent', { type:'mouseMoved', x, y }, sessionId);
      await call('Input.dispatchMouseEvent', { type:'mousePressed', x, y, button:'left', clickCount:1 }, sessionId);
      await call('Input.dispatchMouseEvent', { type:'mouseMoved', x:tx, y:ty, button:'left', buttons:1 }, sessionId);
      await call('Input.dispatchMouseEvent', { type:'mouseReleased', x:tx, y:ty, button:'left', clickCount:1 }, sessionId);
      await call('Runtime.evaluate', { expression:'window.__nvIotConnectComplete = true' }, sessionId);
    }
    const resize = await call('Runtime.evaluate', { expression:`(() => { if(!window.__nvIotResizeRequest || window.__nvIotResizeComplete)return null; const host=[...document.querySelectorAll('[data-nv-graphical-editor-root]')].find(node=>node.dataset.nvArduinoView==='logic'); const cell=host?.closest('.panel-cell'); const divider=[...(cell?.parentElement?.querySelectorAll(':scope > .layout-divider') || [])].find(item=>window.__nvIotResizeRequest?.edge === 'right' ? item._leftCell===cell : window.__nvIotResizeRequest?.edge === 'left' ? item._rightCell===cell : item._leftCell===cell || item._rightCell===cell); if(!divider)return null; const r=divider.getBoundingClientRect(); return { x:r.x+r.width/2, y:Math.max(5,Math.min(window.innerHeight-5,r.y+Math.min(80,r.height/2))) }; })()`, returnByValue:true }, sessionId);
    if (resize.result?.value) {
      const { x, y } = resize.result.value;
      await call('Input.dispatchMouseEvent', { type:'mouseMoved', x, y }, sessionId);
      await call('Input.dispatchMouseEvent', { type:'mousePressed', x, y, button:'left', clickCount:1 }, sessionId);
      await call('Input.dispatchMouseEvent', { type:'mouseMoved', x:x+50, y, button:'left', buttons:1 }, sessionId);
      await call('Input.dispatchMouseEvent', { type:'mouseReleased', x:x+50, y, button:'left', clickCount:1 }, sessionId);
      await call('Runtime.evaluate', { expression:'window.__nvIotResizeComplete = true' }, sessionId);
    }
    const webButton = await call('Runtime.evaluate', { expression:`(() => { const request=window.__nvIotWebButtonRequest || 0; if(request <= (window.__nvIotWebButtonComplete || 0))return null; const host=[...document.querySelectorAll('[data-nv-graphical-editor-root]')].find(node=>node.dataset.nvArduinoView==='web'); const frame=host?.querySelector('iframe'), button=frame?.contentDocument?.querySelector('#toggleButton'); if(!button || button.disabled)return null; const f=frame.getBoundingClientRect(), b=button.getBoundingClientRect(); return { request, x:f.x+frame.clientLeft+b.x+b.width/2, y:f.y+frame.clientTop+b.y+b.height/2 }; })()`, returnByValue:true }, sessionId);
    if (webButton.result?.value) {
      const { request, x, y } = webButton.result.value;
      await call('Input.dispatchMouseEvent', { type:'mouseMoved', x, y }, sessionId);
      await call('Input.dispatchMouseEvent', { type:'mousePressed', x, y, button:'left', clickCount:1 }, sessionId);
      await call('Input.dispatchMouseEvent', { type:'mouseReleased', x, y, button:'left', clickCount:1 }, sessionId);
      await call('Runtime.evaluate', { expression:`window.__nvIotWebButtonComplete = ${request}` }, sessionId);
    }
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  const outcome = await pendingResult;
  if (outcome.exceptionDetails) throw Error(outcome.exceptionDetails.exception?.description || outcome.exceptionDetails.text);
  if (!outcome.result?.value?.ok) throw Error('Production browser did not report success.');
  if (transferBrowser && !process.env.NODEVISION_LAYOUT_ONLY) {
    const directory=path.join(root,'artifacts/blockly');await fs.mkdir(directory,{recursive:true});
    await fs.writeFile(path.join(directory,'transfer-loop.ino'),outcome.result.value.loopGenerated);
    await fs.writeFile(path.join(directory,'transfer-event.ino'),outcome.result.value.eventGenerated);
  }
  if (process.argv.includes('--arduino-project-d')) {
    const directory = path.join(root, 'scripts/fixtures/arduino-acceptance/ProjectD');
    await fs.mkdir(directory, { recursive:true });
    await fs.writeFile(path.join(directory, 'sketch.ino'), outcome.result.value.generatedSource);
  }
  if (process.argv.includes('--arduino-blockly')) {
    const directory = path.join(os.tmpdir(), 'nv-blockly-project-d', 'sketch');
    await fs.mkdir(directory, { recursive:true });
    await fs.writeFile(path.join(directory, 'sketch.ino'), outcome.result.value.generatedSource);
    const artifacts = path.join(root, 'artifacts/blockly');
    await fs.mkdir(artifacts, { recursive:true });
    await fs.writeFile(path.join(artifacts, 'project-d.ino'), outcome.result.value.generatedSource);
  }
  if (process.argv.includes('--arduino-procedural')) {
    const directory = path.join(root, 'artifacts/arduino-procedural');
    await fs.mkdir(directory, { recursive:true });
    await fs.writeFile(path.join(directory, 'wifi.ino'), outcome.result.value.wifiSource);
  }
  if (process.argv.includes('--arduino-blink')) {
    const directory = path.join(root, 'artifacts/arduino-procedural');
    await fs.mkdir(directory, { recursive:true });
    await fs.writeFile(path.join(directory, 'led-on.ino'), outcome.result.value.ledSource);
    await fs.writeFile(path.join(directory, 'blink.ino'), outcome.result.value.blinkSource);
  }
  if (process.argv.includes('--arduino-wifi-construct')) {
    const directory=path.join(root,'artifacts/arduino-procedural'); await fs.mkdir(directory,{recursive:true});
    await fs.writeFile(path.join(directory,'wifi-constructed.ino'),outcome.result.value.wifiSource);
  }
  if (process.argv.includes('--arduino-project-e')) {
    const directory=path.join(root,'artifacts/project-e'); await fs.mkdir(directory,{recursive:true});
    await fs.writeFile(path.join(directory,'project-e.ino'),outcome.result.value.generatedSource);
  }
  if (process.argv.includes('--arduino-numeric')) {
    const directory=path.join(root,'artifacts/project-f');await fs.mkdir(directory,{recursive:true});
    await fs.writeFile(path.join(directory,'project-f.ino'),outcome.result.value.generatedSource);
  }
  if (recursiveBrowser && process.env.NODEVISION_V4_RESULT) await fs.writeFile(process.env.NODEVISION_V4_RESULT,outcome.result.value.source);
  if (migrationBrowser && process.env.NODEVISION_V4_MIGRATION_DIR) for (const [index,source] of outcome.result.value.sources.entries()) {
    const name=['D','E','F'][index],dir=path.join(process.env.NODEVISION_V4_MIGRATION_DIR,name);await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,`${name}.ino`),source);
  }
  if (process.argv.includes('--arduino-layout-restart')) {
    const port=server.address().port;
    socket.close();await stopBrowser(browser);socket=null;browser=null;
    server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await app?.locals.dispose?.();
    app=await createApp({runtimeRoot:temporary,applicationSystemRoot:applicationRoot,nodeModulesDir:path.join(root,'ApplicationSystem/node_modules'),host:'127.0.0.1',port,arduinoServices});
    server=http.createServer(app);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
    const restarted=await startTestBrowser({profileRoot:started.profile,pipeTransport,singleProcess:process.env.NODEVISION_TEST_CHROMIUM_SINGLE_PROCESS==='1',reuseProfileOnRetry:true});
    ({browser,socket}=restarted);const restartCall=restarted.call;
    const {sessionId:restartSession}=await restartCall('Target.attachToTarget',{targetId:restarted.target.targetId,flatten:true});
    await restartCall('Runtime.enable',{},restartSession);await restartCall('Page.enable',{},restartSession);
    if (workspaceSize) await restartCall('Emulation.setDeviceMetricsOverride',{width:workspaceSize[0],height:workspaceSize[1],deviceScaleFactor:1,mobile:false},restartSession);
    await restartCall('Page.navigate',{url:`http://127.0.0.1:${port}/`},restartSession);
    for(let i=0;i<200;i++){const state=await restartCall('Runtime.evaluate',{expression:"location.origin !== 'null' && document.readyState === 'complete'",returnByValue:true},restartSession);if(state.result?.value)break;await new Promise(resolve=>setTimeout(resolve,50));}
    const restartScript=await fs.readFile(new URL('./arduino-layout-restart-browser.mjs',import.meta.url),'utf8');
    const result=await restartCall('Runtime.evaluate',{expression:`window.__nvRestartExpected=${JSON.stringify({path:outcome.result.value.path,viewport:outcome.result.value.viewport})};\n${restartScript}`,awaitPromise:true,returnByValue:true,userGesture:true},restartSession);
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    if(!result.result?.value?.ok)throw Error('Restart browser did not report success.');
    const shot=await restartCall('Page.captureScreenshot',{format:'png'},restartSession),directory=path.join(root,'artifacts/arduino-workspace');await fs.mkdir(directory,{recursive:true});
    await fs.writeFile(path.join(directory,`restored-${workspaceSize?.join('-') || 'default'}.png`),Buffer.from(shot.data,'base64'));
    outcome.result.value.checks.push(...result.result.value.checks);
  }
  console.log('PASS: ' + outcome.result.value.checks.join(', '));
} finally {
  socket?.close(); await stopBrowser(browser); server?.closeAllConnections();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  await app?.locals.dispose?.();
  await fs.rm(temporary, { recursive:true, force:true, maxRetries:5, retryDelay:100 });
}

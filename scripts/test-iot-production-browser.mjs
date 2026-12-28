// Run the IoT lifecycle through the real application server with a disposable runtime root.
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { stopBrowser } from './r1/stop-browser.mjs';

const root = path.resolve(import.meta.dirname, '..');
const dropdownBrowser=process.argv.includes('--arduino-dropdown') || process.argv.includes('--arduino-dropdown-small');
const transferBrowser=process.argv.includes('--arduino-transfer');
const recursiveBrowser=process.argv.includes('--arduino-v4');
const serialBrowser=process.argv.includes('--arduino-serial-review');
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
  // Exercise ordinary package discovery while keeping the browser runtime disposable.
  if ((compileBrowser || serialBrowser) && process.argv.includes('--arduino-default-toolchain')) {
    await fs.mkdir(path.join(temporary, 'node_modules', '.cache'), {recursive:true});
    await fs.symlink(path.join(root, 'node_modules', '.cache', 'nv-arduino'), path.join(temporary, 'node_modules', '.cache', 'nv-arduino'));
    delete process.env.NODEVISION_ARDUINO_DATA_DIR;
    delete process.env.ARDUINO_DIRECTORIES_DATA;
  }
  const { default:createApp } = await import(pathToFileURL(path.join(applicationRoot, 'server.mjs')).href);
  app = await createApp({ runtimeRoot:temporary, applicationSystemRoot:applicationRoot, nodeModulesDir:path.join(root, 'ApplicationSystem/node_modules'), host:'127.0.0.1', port:0 });
  server = http.createServer(app);
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  browser = spawn('chromium', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', pipeTransport?'--remote-debugging-pipe':'--remote-debugging-port=0', `--user-data-dir=${temporary}/browser`, 'about:blank'], { stdio:pipeTransport?['ignore', 'ignore', 'pipe', 'pipe', 'pipe']:['ignore', 'ignore', 'pipe'] });
  if (pipeTransport) {
    browser.stderr.resume();
    let buffer='';
    socket={ send(message) { browser.stdio[3].write(message+'\0'); }, close() { browser.stdio[3].end(); }, onmessage:null };
    browser.stdio[3].on('error',()=>{});
    browser.stdio[4].setEncoding('utf8');
    browser.stdio[4].on('data',chunk=>{
      buffer+=chunk;
      let end;
      while ((end=buffer.indexOf('\0'))!==-1) {
        const data=buffer.slice(0,end); buffer=buffer.slice(end+1);
        if (data) socket.onmessage?.({data});
      }
    });
  } else {
    const endpoint = await new Promise((resolve, reject) => {
      let output = ''; const timer = setTimeout(() => reject(Error('Chromium endpoint timeout')), 20000);
      browser.stderr.on('data', data => { output += data; const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timer); resolve(match[1]); } });
      browser.once('exit', () => { clearTimeout(timer); reject(Error('Chromium exited')); });
    });
    socket = new WebSocket(endpoint); await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Chromium debugging connection timed out')), 20000);
      socket.onopen = () => { clearTimeout(timer); resolve(); };
      socket.onerror = error => { clearTimeout(timer); reject(error); };
    });
  }
  let sequence = 0; const pending = new Map();
  socket.onmessage = event => { const message = JSON.parse(event.data), request = pending.get(message.id); if (!request) return; pending.delete(message.id); message.error ? request.reject(Error(message.error.message)) : request.resolve(message.result); };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const timeout = (process.argv.includes('--arduino-project-e') || process.argv.includes('--arduino-numeric')) ? (params.awaitPromise ? 360000 : 30000) : 180000;
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error(`${method} timed out`)); }, timeout);
    pending.set(id, { resolve:value => { clearTimeout(timer); resolve(value); }, reject:error => { clearTimeout(timer); reject(error); } });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page');
  const { sessionId } = await call('Target.attachToTarget', { targetId:target.targetId, flatten:true });
  await call('Runtime.enable', {}, sessionId); await call('Page.enable', {}, sessionId);
  if (migrationBrowser || recursiveBrowser || transferBrowser || dropdownBrowser || process.argv.includes('--arduino-project-d') || process.argv.includes('--arduino-blockly') || process.argv.includes('--arduino-procedural') || process.argv.includes('--arduino-blink') || process.argv.includes('--arduino-inspector') || process.argv.includes('--arduino-wifi-construct') || process.argv.includes('--arduino-project-e') || process.argv.includes('--arduino-numeric')) await call('Emulation.setDeviceMetricsOverride', { width:process.argv.includes('--arduino-dropdown-small')?900:1600, height:process.argv.includes('--arduino-dropdown-small')?700:1000, deviceScaleFactor:1, mobile:false }, sessionId);
  await call('Page.navigate', { url:`http://127.0.0.1:${server.address().port}/` }, sessionId);
  for (let i = 0; i < 200; i++) {
    const state = await call('Runtime.evaluate', { expression:"location.origin !== 'null' && document.readyState === 'complete'", returnByValue:true }, sessionId);
    if (state.result?.value) break;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  const browserScript = boardManagerBrowser ? './arduino-board-manager-production-browser.mjs' : serialBrowser ? './arduino-serial-production-browser.mjs' : compileBrowser ? './arduino-compile-production-browser.mjs' : migrationBrowser ? './arduino-v4-migration-browser.mjs' : recursiveBrowser ? './arduino-v4-production-browser.mjs' : transferBrowser ? './arduino-transfer-production-browser.mjs' : dropdownBrowser ? './arduino-dropdown-production-browser.mjs' : process.argv.includes('--arduino-numeric') ? './arduino-numeric-production-browser.mjs' : process.argv.includes('--arduino-project-e') ? './arduino-project-e-browser.mjs' : process.argv.includes('--arduino-wifi-construct') ? './arduino-wifi-construction-browser.mjs' : process.argv.includes('--arduino-inspector') ? './arduino-inspector-production-browser.mjs' : process.argv.includes('--arduino-blink') ? './arduino-blink-production-browser.mjs' : process.argv.includes('--arduino-procedural') ? './arduino-procedural-production-browser.mjs' : process.argv.includes('--arduino-blockly') ? './arduino-blockly-production-browser.mjs' : process.argv.includes('--arduino-project-d') ? './arduino-project-d-browser.mjs' : process.argv.includes('--arduino-insert') ? './arduino-insert-production-browser.mjs' : process.argv.includes('--arduino-led') ? './arduino-led-production-browser.mjs' : process.argv.includes('--arduino-panels') ? './arduino-panels-production-browser.mjs' : process.argv.includes('--arduino-sharing') ? './arduino-sharing-production-browser.mjs' : process.argv.includes('--arduino-web') ? './arduino-web-production-browser.mjs' : './iot-production-browser.mjs';
  let expression = await fs.readFile(new URL(browserScript, import.meta.url), 'utf8');
  if (compileBrowser) expression=`window.__nvCompileError = ${JSON.stringify(process.argv.includes('--arduino-compile-errors'))}; window.__nvFlashReview = ${JSON.stringify(process.argv.includes('--arduino-flash-review'))}; window.__nvExpectedCore = ${JSON.stringify(process.env.NODEVISION_TEST_ARDUINO_CORE || '2.0.17')}; window.__nvHeartbeatSource = ${JSON.stringify(await fs.readFile(path.join(root,'scripts/fixtures/arduino-acceptance/SerialHeartbeat/SerialHeartbeat.ino'),'utf8'))};\n`+expression;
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
  for (let i = 0; i < 10000 && !completed; i++) {
    if (transferBrowser || dropdownBrowser || process.argv.includes('--arduino-project-d') || process.argv.includes('--arduino-blockly') || process.argv.includes('--arduino-procedural') || process.argv.includes('--arduino-blink') || process.argv.includes('--arduino-inspector') || process.argv.includes('--arduino-wifi-construct') || process.argv.includes('--arduino-project-e') || process.argv.includes('--arduino-numeric')) {
      const requested = await call('Runtime.evaluate', { expression:'window.__nvIotCaptureRequest || null', returnByValue:true }, sessionId);
      if (/^[a-z-]+$/.test(requested.result?.value || '')) {
        const directory = path.join(root, process.argv.includes('--arduino-numeric') ? 'artifacts/project-f' : dropdownBrowser || process.argv.includes('--arduino-project-e') ? 'artifacts/project-e' : process.argv.includes('--arduino-procedural') || process.argv.includes('--arduino-blink') || process.argv.includes('--arduino-inspector') || process.argv.includes('--arduino-wifi-construct') ? 'artifacts/arduino-procedural' : transferBrowser || process.argv.includes('--arduino-blockly') ? 'artifacts/blockly' : 'scripts/fixtures/arduino-acceptance/ProjectD/screenshots');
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
    const resize = await call('Runtime.evaluate', { expression:`(() => { if(!window.__nvIotResizeRequest || window.__nvIotResizeComplete)return null; const host=[...document.querySelectorAll('[data-nv-graphical-editor-root]')].find(node=>node.dataset.nvArduinoView==='logic'); const cell=host?.closest('.panel-cell'); const divider=[...(cell?.parentElement?.querySelectorAll(':scope > .layout-divider') || [])].find(item=>item._leftCell===cell || item._rightCell===cell); if(!divider)return null; const r=divider.getBoundingClientRect(); return { x:r.x+r.width/2, y:Math.max(5,Math.min(window.innerHeight-5,r.y+Math.min(80,r.height/2))) }; })()`, returnByValue:true }, sessionId);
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
  console.log('PASS: ' + outcome.result.value.checks.join(', '));
} finally {
  socket?.close(); await stopBrowser(browser); server?.closeAllConnections();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  await app?.locals.dispose?.();
  await fs.rm(temporary, { recursive:true, force:true, maxRetries:5, retryDelay:100 });
}

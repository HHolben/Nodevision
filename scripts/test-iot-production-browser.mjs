// Run the IoT lifecycle through the real application server with a disposable runtime root.
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { stopBrowser } from './r1/stop-browser.mjs';

const root = path.resolve(import.meta.dirname, '..');
const applicationRoot = process.env.NODEVISION_IOT_APPLICATION_ROOT || path.join(root, 'ApplicationSystem');
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-iot-app-'));
process.env.NODEVISION_ROOT = temporary;
let server, browser, socket;
try {
  await fs.mkdir(path.join(temporary, 'Notebook'));
  const { default:createApp } = await import(pathToFileURL(path.join(applicationRoot, 'server.mjs')).href);
  const app = await createApp({ runtimeRoot:temporary, applicationSystemRoot:applicationRoot, nodeModulesDir:path.join(root, 'ApplicationSystem/node_modules'), host:'127.0.0.1', port:0 });
  server = http.createServer(app);
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  browser = spawn('chromium', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--remote-debugging-port=0', `--user-data-dir=${temporary}/browser`, 'about:blank'], { stdio:['ignore', 'ignore', 'pipe'] });
  const endpoint = await new Promise((resolve, reject) => {
    let output = ''; const timer = setTimeout(() => reject(Error('Chromium endpoint timeout')), 20000);
    browser.stderr.on('data', data => { output += data; const match = output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if (match) { clearTimeout(timer); resolve(match[1]); } });
    browser.once('exit', () => { clearTimeout(timer); reject(Error('Chromium exited')); });
  });
  socket = new WebSocket(endpoint); await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0; const pending = new Map();
  socket.onmessage = event => { const message = JSON.parse(event.data), request = pending.get(message.id); if (!request) return; pending.delete(message.id); message.error ? request.reject(Error(message.error.message)) : request.resolve(message.result); };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error(`${method} timed out`)); }, 90000);
    pending.set(id, { resolve:value => { clearTimeout(timer); resolve(value); }, reject:error => { clearTimeout(timer); reject(error); } });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page');
  const { sessionId } = await call('Target.attachToTarget', { targetId:target.targetId, flatten:true });
  await call('Runtime.enable', {}, sessionId); await call('Page.enable', {}, sessionId);
  if (process.argv.includes('--arduino-project-d')) await call('Emulation.setDeviceMetricsOverride', { width:1600, height:1000, deviceScaleFactor:1, mobile:false }, sessionId);
  await call('Page.navigate', { url:`http://127.0.0.1:${server.address().port}/` }, sessionId);
  for (let i = 0; i < 200; i++) {
    const state = await call('Runtime.evaluate', { expression:"location.origin !== 'null' && document.readyState === 'complete'", returnByValue:true }, sessionId);
    if (state.result?.value) break;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  const browserScript = process.argv.includes('--arduino-project-d') ? './arduino-project-d-browser.mjs' : process.argv.includes('--arduino-insert') ? './arduino-insert-production-browser.mjs' : process.argv.includes('--arduino-led') ? './arduino-led-production-browser.mjs' : process.argv.includes('--arduino-panels') ? './arduino-panels-production-browser.mjs' : process.argv.includes('--arduino-sharing') ? './arduino-sharing-production-browser.mjs' : process.argv.includes('--arduino-web') ? './arduino-web-production-browser.mjs' : './iot-production-browser.mjs';
  const expression = await fs.readFile(new URL(browserScript, import.meta.url), 'utf8');
  let completed = false;
  const pendingResult = call('Runtime.evaluate', { expression, awaitPromise:true, returnByValue:true, userGesture:true }, sessionId);
  pendingResult.finally(() => { completed = true; }).catch(() => {});
  for (let i = 0; i < 1000 && !completed; i++) {
    if (process.argv.includes('--arduino-project-d')) {
      const requested = await call('Runtime.evaluate', { expression:'window.__nvIotCaptureRequest || null', returnByValue:true }, sessionId);
      if (/^[a-z-]+$/.test(requested.result?.value || '')) {
        const directory = path.join(root, 'scripts/fixtures/arduino-acceptance/ProjectD/screenshots');
        await fs.mkdir(directory, { recursive:true });
        const shot = await call('Page.captureScreenshot', { format:'png' }, sessionId);
        await fs.writeFile(path.join(directory, requested.result.value + '.png'), Buffer.from(shot.data, 'base64'));
        await call('Runtime.evaluate', { expression:`window.__nvIotCaptureComplete = ${JSON.stringify(requested.result.value)}; window.__nvIotCaptureRequest = null` }, sessionId);
      }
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
  if (process.argv.includes('--arduino-project-d')) {
    const directory = path.join(root, 'scripts/fixtures/arduino-acceptance/ProjectD');
    await fs.mkdir(directory, { recursive:true });
    await fs.writeFile(path.join(directory, 'sketch.ino'), outcome.result.value.generatedSource);
  }
  console.log('PASS: ' + outcome.result.value.checks.join(', '));
} finally {
  socket?.close(); await stopBrowser(browser); server?.closeAllConnections();
  if (server?.listening) await new Promise(resolve => server.close(resolve));
  await fs.rm(temporary, { recursive:true, force:true, maxRetries:5, retryDelay:100 });
}

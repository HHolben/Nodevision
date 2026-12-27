// Exercise the generated, standalone page in Chromium against a local HTTP stub.
// This is browser and host verification, not ESP32 or Wokwi execution.
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { recognizeArduinoWebpages } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/ArduinoWebResources.mjs';
import { stopBrowser } from './r1/stop-browser.mjs';

const root = path.resolve(import.meta.dirname, '..');
const sketch = await fs.readFile(process.env.NODEVISION_PROJECT_D_SKETCH || path.join(root, 'scripts/fixtures/arduino-acceptance/ProjectD/sketch.ino'), 'utf8');
const page = recognizeArduinoWebpages(sketch).resources.find(item => item.routes.length);
if (!page) throw Error('Generated webpage not found.');
const metadata = sketch.match(/^\/\/ @nodevision-iot-v2 ([A-Za-z0-9+/=]+)$/m);
const model = JSON.parse(Buffer.from(metadata[1], 'base64').toString('utf8'));
const variable = model.variables.find(item => item.name === 'ledState');
const action = model.widgets.find(item => item.type === 'button');
let value = false, actions = 0, unauthorized = 0, unavailable = false, browser, socket;
const authorization = 'Basic ' + Buffer.from('wokwi:simulation-only').toString('base64');
const server = http.createServer(async (req, res) => {
  if (req.url === '/') { res.writeHead(200, {'Content-Type':'text/html'}); res.end(page.html); return; }
  if (req.headers.authorization !== authorization) { unauthorized++; res.writeHead(403); res.end(); return; }
  if (unavailable) { res.writeHead(503); res.end(); return; }
  if (req.method === 'GET' && req.url === '/__nodevision/state') { res.writeHead(200, {'Content-Type':'application/json','Cache-Control':'no-store'}); res.end(JSON.stringify({[variable.id]:value})); return; }
  if (req.method === 'POST' && req.url === '/__nodevision/action') {
    let body = ''; for await (const part of req) body += part;
    const params = new URLSearchParams(body);
    if (req.headers['x-nodevision-action'] !== '1' || [...params].length !== 1 || params.get('action') !== action.id) { res.writeHead(400); res.end(); return; }
    actions++; value = !value; await new Promise(resolve => setTimeout(resolve, 120));
    res.writeHead(200, {'Content-Type':'application/json'}); res.end('{"ok":true}'); return;
  }
  res.writeHead(404); res.end();
});
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-deployed-page-'));
try {
  await new Promise((resolve, reject) => { server.once('error',reject); server.listen(0,'127.0.0.1',resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const denied = await fetch(origin + '/__nodevision/action', {method:'POST', body:new URLSearchParams({action:action.id}), headers:{'X-Nodevision-Action':'1'}});
  if (denied.status !== 403 || value) throw Error('Unauthenticated action was not rejected.');
  browser = spawn('chromium',['--headless','--disable-gpu','--disable-dev-shm-usage','--remote-debugging-port=0',`--user-data-dir=${temporary}/browser`,'about:blank'],{stdio:['ignore','ignore','pipe']});
  const endpoint = await new Promise((resolve,reject) => { let output=''; const timer=setTimeout(()=>reject(Error('Chromium endpoint timeout')),20000); browser.stderr.on('data',data=>{output+=data; const match=output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if(match){clearTimeout(timer);resolve(match[1]);}}); browser.once('exit',()=>reject(Error('Chromium exited'))); });
  socket = new WebSocket(endpoint); await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  let sequence=0; const pending=new Map();
  socket.onmessage=event=>{const message=JSON.parse(event.data), request=pending.get(message.id);if(!request)return;pending.delete(message.id);message.error?request.reject(Error(message.error.message)):request.resolve(message.result);};
  const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++sequence;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
  const target=(await call('Target.getTargets')).targetInfos.find(item=>item.type==='page');
  const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
  await call('Runtime.enable',{},sessionId); await call('Page.enable',{},sessionId);
  await call('Emulation.setDeviceMetricsOverride',{width:1000,height:700,deviceScaleFactor:1,mobile:false},sessionId);
  await call('Page.navigate',{url:origin+'/'},sessionId);
  const evaluate=async expression=>{const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},sessionId);if(result.exceptionDetails)throw Error(result.exceptionDetails.text);return result.result.value;};
  const wait=async (expression,label)=>{for(let i=0;i<300;i++){if(await evaluate(expression))return;await new Promise(resolve=>setTimeout(resolve,25));}throw Error('Timeout: '+label);};
  await wait("document.querySelector('[aria-label=Username]') && document.querySelector('#ledStatus')?.textContent === 'Unavailable'",'sign-in state');
  await evaluate(`(() => {document.querySelector('[aria-label=Username]').value='wokwi';document.querySelector('[aria-label=Password]').value='incorrect';document.querySelector('form').requestSubmit();})()`);
  for (let i=0; i<100 && unauthorized<2; i++) await new Promise(resolve=>setTimeout(resolve,25));
  if (unauthorized<2) throw Error('The incorrect credentials were not submitted.');
  await wait("!document.querySelector('form')?.hidden && document.querySelector('#toggleButton')?.disabled",'incorrect credentials rejected');
  if (value || actions) throw Error('Rejected credentials changed the device state.');
  await evaluate(`(() => {document.querySelector('[aria-label=Username]').value='wokwi';document.querySelector('[aria-label=Password]').value='simulation-only';document.querySelector('form').requestSubmit();})()`);
  await wait("document.querySelector('#ledStatus')?.textContent === 'OFF' && document.querySelector('#ledMirror')?.textContent === 'OFF' && !document.querySelector('#toggleButton')?.disabled",'initial authenticated state');
  const screenshot = async name => {const data=await call('Page.captureScreenshot',{format:'png'},sessionId);const directory=process.env.NODEVISION_PROJECT_D_SKETCH ? path.join(root,'artifacts/blockly') : path.join(root,'scripts/fixtures/arduino-acceptance/ProjectD/screenshots');await fs.mkdir(directory,{recursive:true});await fs.writeFile(path.join(directory,name+'.png'),Buffer.from(data.data,'base64'));};
  await screenshot('standalone-off');
  for(let i=0;i<4;i++){
    const rect=await evaluate("(() => {const r=document.querySelector('#toggleButton').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',...rect},sessionId);await call('Input.dispatchMouseEvent',{type:'mousePressed',...rect,button:'left',clickCount:1},sessionId);await call('Input.dispatchMouseEvent',{type:'mouseReleased',...rect,button:'left',clickCount:1},sessionId);
    if (i===0) { await call('Input.dispatchMouseEvent',{type:'mousePressed',...rect,button:'left',clickCount:1},sessionId); await call('Input.dispatchMouseEvent',{type:'mouseReleased',...rect,button:'left',clickCount:1},sessionId); }
    const expected=i%2===0?'ON':'OFF';
    await wait(`document.querySelector('#ledStatus')?.textContent === '${expected}' && document.querySelector('#ledMirror')?.textContent === '${expected}' && !document.querySelector('#toggleButton')?.disabled`,'toggle and both displays');
    if (actions!==i+1 || value!==(i%2===0)) throw Error('Unexpected action count or state.');
    if(i===0) {
      await screenshot('standalone-on');
      await call('Page.reload',{},sessionId);
      await wait("document.querySelector('[aria-label=Username]') && document.querySelector('#ledStatus')?.textContent === 'Unavailable'",'reloaded sign-in state');
      await evaluate(`(() => {document.querySelector('[aria-label=Username]').value='wokwi';document.querySelector('[aria-label=Password]').value='simulation-only';document.querySelector('form').requestSubmit();})()`);
      await wait("document.querySelector('#ledStatus')?.textContent === 'ON' && document.querySelector('#ledMirror')?.textContent === 'ON'",'refresh retrieves current state');
    }
  }
  value = true;
  await wait("document.querySelector('#ledStatus')?.textContent === 'ON'",'short interval polls independently');
  if (!await evaluate("document.querySelector('#ledMirror')?.textContent === 'OFF'")) throw Error('The longer display interval was not respected.');
  const rect=await evaluate("(() => {const r=document.querySelector('#toggleButton').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()");
  await call('Input.dispatchMouseEvent',{type:'mousePressed',...rect,button:'left',clickCount:1},sessionId);await call('Input.dispatchMouseEvent',{type:'mouseReleased',...rect,button:'left',clickCount:1},sessionId);
  await wait("document.querySelector('#ledStatus')?.textContent === 'OFF' && document.querySelector('#ledMirror')?.textContent === 'OFF'",'action immediately refreshes both displays');
  if (actions !== 5 || value) throw Error('The follow-up action did not update the state.');
  unavailable=true;
  await wait("document.querySelector('#ledStatus')?.textContent === 'Unavailable'",'failure indication');
  unavailable=false;
  await wait("document.querySelector('#ledStatus')?.textContent === 'OFF' && document.querySelector('#ledMirror')?.textContent === 'OFF'",'interval polling recovery');
  console.log('PASS: standalone sign-in and invalid-credential rejection, four native clicks, duplicate suppression, page refresh, two display intervals, action refresh, and connection recovery');
} finally {
  socket?.close(); await stopBrowser(browser); server.closeAllConnections(); if(server.listening) await new Promise(resolve=>server.close(resolve)); await fs.rm(temporary,{recursive:true,force:true});
}

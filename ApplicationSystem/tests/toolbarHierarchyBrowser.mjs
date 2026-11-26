// Nodevision/ApplicationSystem/tests/toolbarHierarchyBrowser.mjs
// Exercises real toolbar modules with Chromium pointer input against a disposable HTML editor fixture.
import http from 'node:http';
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { resolve, extname } from 'node:path';
import WebSocket from 'ws';

const root = resolve('ApplicationSystem/public');
const html = `<!doctype html><link rel="stylesheet" href="/Stylesheets/ToolbarStyles.css">
<div id="global-toolbar"></div><div id="sub-toolbar"></div>
<div id="wysiwyg" contenteditable="true"><h1>Heading</h1><p>Paragraph</p></div>
<script type="module">window.NodevisionState={currentMode:'HTMLediting'};
try { const m=await import('/panels/createToolbar.mjs'); await m.createToolbar('#global-toolbar','HTMLediting'); window.ready=true; }
catch(e){window.failure=e.stack}</script>`;
const server = http.createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://local').pathname);
    if (path === '/') { res.setHeader('Content-Type', 'text/html'); return res.end(html); }
    if (path === '/api/session') { res.setHeader('Content-Type', 'application/json'); return res.end('{"loggedIn":false}'); }
    const file = resolve(root, '.' + path);
    if (!file.startsWith(root + '/')) throw Error('invalid path');
    const type = { '.mjs':'text/javascript', '.js':'text/javascript', '.json':'application/json', '.css':'text/css', '.svg':'image/svg+xml' }[extname(file)];
    if (type) res.setHeader('Content-Type', type);
    res.end(await readFile(file));
  } catch { res.statusCode=404; res.end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const chrome = spawn('chromium', ['--headless', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', '--user-data-dir=/tmp/nodevision-toolbar-browser-' + process.pid, 'about:blank'], { stdio: ['ignore','ignore','pipe'] });
let output = '';
const wsUrl = await new Promise((resolveUrl, reject) => {
  const timer = setTimeout(() => reject(Error(output)), 10000);
  chrome.stderr.on('data', b => { output += b; const m = output.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(timer); resolveUrl(m[1]); } });
  chrome.on('exit', () => reject(Error(output)));
});
let id = 0;
const socket = new WebSocket(wsUrl);
await new Promise(r => socket.once('open', r));
const pending = new Map();
socket.on('message', raw => { const m=JSON.parse(raw); if (m.id && pending.has(m.id)) { const {resolve, reject}=pending.get(m.id); pending.delete(m.id); m.error ? reject(Error(m.error.message)) : resolve(m.result); } });
function call(method, params={}, sessionId) { const n=++id; socket.send(JSON.stringify({id:n,method,params,sessionId})); return new Promise((resolve,reject)=>pending.set(n,{resolve,reject})); }
const wait = ms => new Promise(r=>setTimeout(r,ms));
const target = await call('Target.createTarget', {url:'about:blank'});
const {sessionId} = await call('Target.attachToTarget', {targetId:target.targetId,flatten:true});
const send = (method,params={}) => call(method,params,sessionId);
async function evaluate(expression) { const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw Error(r.exceptionDetails.text); return r.result.value; }
async function move(x,y) { await send('Input.dispatchMouseEvent',{type:'mouseMoved',x,y}); await wait(100); }
async function click(x,y) { await move(x,y); await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1}); await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1}); }
async function rect(selector) { return evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}})()`); }
function assert(value, message) { if (!value) throw Error(message); }
try {
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:800,height:600,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:`http://127.0.0.1:${port}/`});
  for(let i=0;i<100 && !await evaluate('window.ready || window.failure');i++) await wait(100);
  assert(await evaluate('window.ready'), 'toolbar fixture failed: ' + await evaluate('window.failure'));
  const results=[];
  for (const [width,height] of [[1600,900],[1200,900],[800,600],[480,600]]) {
    await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false}); await wait(150);
    const main = await rect('#global-toolbar > [data-heading="Insert"] > button'); assert(main,'Insert missing');
    await move(main.x+main.width/2,main.y+main.height/2);
    const item = await rect('#global-toolbar > [data-heading="Insert"] > .toolbar-dropdown-panel > [data-heading="Insert Text"] > button'); assert(item,'Insert Text missing');
    await move(item.x+item.width/2,item.y+item.height/2);
    const nested = await rect('[data-heading="Insert Text"] > .toolbar-dropdown-panel'); assert(nested && nested.width>0,'nested menu missing');
    const direct = await evaluate(`(()=>{const p=document.querySelector('#global-toolbar > [data-heading="Insert"] > .toolbar-dropdown-panel');return [...p.children].map(x=>x.dataset.heading)})()`);
    assert(!direct.includes('Bold'), 'Bold is incorrectly a root item');
    assert(nested.x>=0 && nested.right<=width && nested.y>=0 && nested.bottom<=height, 'nested menu out of viewport: ' + JSON.stringify({width,height,nested}));
    await move(nested.x+Math.min(20,nested.width/2),nested.y+Math.min(20,nested.height/2)); await wait(600);
    assert(await evaluate(`getComputedStyle(document.querySelector('[data-heading="Insert Text"] > .toolbar-dropdown-panel')).display !== 'none'`), 'submenu closed during pointer travel');
    if (width === 480) assert(nested.right <= item.x + 1, 'narrow submenu did not flip left');
    if (height === 600) {
      await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:nested.x+30,y:nested.y+30,deltaX:0,deltaY:2000}); await wait(150);
      assert(await evaluate(`(()=>{const e=document.querySelector('[data-heading="Insert Text"] > .toolbar-dropdown-panel');return e.scrollTop > 0 && e.scrollTop + e.clientHeight >= e.scrollHeight - 2})()`), 'last submenu item is not reachable by scrolling');
    }
    results.push({width,height,insert:main,nested});
    await mkdir('docs/toolbar-hierarchy-screenshots',{recursive:true});
    const shot=await send('Page.captureScreenshot',{format:'png'}); await writeFile(`docs/toolbar-hierarchy-screenshots/insert-text-${width}x${height}.png`,Buffer.from(shot.data,'base64'));
    await move(width-2,height-2); await wait(700);
  }
  await send('Emulation.setDeviceMetricsOverride',{width:800,height:600,deviceScaleFactor:1,mobile:false}); await wait(150);
  let main = await rect('#global-toolbar > [data-heading="Insert"] > button'); await move(main.x+20,main.y+10);
  const reference = await rect('#global-toolbar > [data-heading="Insert"] > .toolbar-dropdown-panel > [data-heading="References"] > button');
  await click(reference.x+30,reference.y+10); await wait(200);
  assert(await evaluate(`document.querySelector('#sub-toolbar').children.length > 0`), 'References sub-toolbar did not open');
  assert(await evaluate(`!document.querySelector('[data-heading="References"] > .toolbar-dropdown-panel')`), 'References must not open a dropdown');
  await move(799,599); await wait(700); await move(main.x+20,main.y+10);
  const text = await rect('[data-heading="Insert"] > .toolbar-dropdown-panel > [data-heading="Insert Text"] > button');
  await move(text.x+30,text.y+10);
  await evaluate(`document.querySelector('[data-heading="Insert"] > .toolbar-dropdown-panel').dispatchEvent(new Event('scroll'))`);
  assert(await evaluate(`getComputedStyle(document.querySelector('[data-heading="Insert Text"] > .toolbar-dropdown-panel')).display === 'none'`), 'parent scrolling must close the fixed child');
  console.log(JSON.stringify({status:'pass',results,references:'sub-toolbar opened',parentScroll:'child closed'},null,2));
} finally { socket.close(); chrome.kill(); server.close(); await rm('/tmp/nodevision-toolbar-browser-' + process.pid, {recursive:true,force:true,maxRetries:3}); }

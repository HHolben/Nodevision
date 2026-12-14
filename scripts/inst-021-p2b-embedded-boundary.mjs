// Exercise a proposed trusted same-tab shell with fake audio in a real browser.
// This is an isolated security fixture, not the production microphone interface.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { stopBrowser } from './r1/stop-browser.mjs';

const temp = await mkdtemp('/tmp/nv-p2b-embedded-');
const servers = []; let browser, ws, dialogEvent;
async function listen(handler) {
  const server = createServer(handler); servers.push(server);
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return server.address().port;
}
try {
  let shellOrigin, recorderOrigin, workspaceOrigin, recorderLoads = 0, workspaceCookie = false;
  const recorderPort = await listen((req, res) => {
    if (req.url === '/loaded') { recorderLoads++; res.writeHead(204).end(); return; }
    res.writeHead(200, {
      'Content-Type': 'text/html',
      'Content-Security-Policy': `frame-ancestors ${shellOrigin}`,
      'Permissions-Policy': 'microphone=(self)',
      'Cache-Control': 'no-store'
    }).end(`<!doctype html><button id="record">Record in trusted surface</button><script>
      fetch('/loaded'); parent.postMessage({kind:'recorder-ready'}, '*');
      record.onclick = async event => {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({audio:true});
          const tracks = stream.getTracks(); const fake = tracks.every(t => /fake/i.test(t.label));
          tracks.forEach(t => t.stop());
          parent.postMessage({kind:'record', trusted:event.isTrusted, fake, stopped:tracks.every(t=>t.readyState==='ended')}, '*');
        } catch (error) { parent.postMessage({kind:'record', error:error.name + ': ' + error.message}, '*'); }
      };
    </script>`);
  });
  recorderOrigin = `http://nodevision-microphone-boundary.localhost:${recorderPort}`;
  const workspacePort = await listen((req, res) => {
    if (req.url === '/seed') { res.writeHead(200, {'Set-Cookie':'fixture=present; SameSite=Lax; HttpOnly; Path=/'}).end('seeded'); return; }
    workspaceCookie = /(?:^|;\s*)fixture=present(?:;|$)/.test(req.headers.cookie || '');
    res.writeHead(200, {'Content-Type':'text/html', 'Cache-Control':'no-store'}).end(`<!doctype html><button id="underlay" style="position:fixed;inset:0">Untrusted workspace overlay</button><script>
      let parentBlocked=false; try { parent.document.body.textContent='compromised'; } catch { parentBlocked=true; }
      underlay.onclick=()=>parent.postMessage({kind:'underlay'}, '*');
      addEventListener('message', event => { if (event.data?.kind === 'compatibility') { const confirmed=confirm('Workspace dialog fixture'); parent.postMessage({kind:'dialog-result',confirmed}, '*'); } });
      (async()=>{let mic; try {const stream=await navigator.mediaDevices.getUserMedia({audio:true}); stream.getTracks().forEach(t=>t.stop()); mic='granted';} catch(e){mic=e.name;}
        parent.postMessage({kind:'workspace',parentBlocked,mic}, '*');})();
      const attack=document.createElement('iframe'); attack.src=${JSON.stringify(recorderOrigin)}; attack.allow='microphone'; document.body.append(attack);
    </script>`);
  });
  workspaceOrigin = `http://localhost:${workspacePort}`;
  const shellPort = await listen((req, res) => {
    res.writeHead(200, {'Content-Type':'text/html', 'Permissions-Policy':`microphone=(self "${recorderOrigin}"), camera=(), fullscreen=()`, 'Cache-Control':'no-store'}).end(`<!doctype html><style>html,body{margin:0} iframe{border:0;position:fixed;inset:0;width:100%;height:100%} #trusted{z-index:10}</style>
      <iframe id="workspace" sandbox="allow-scripts allow-same-origin allow-forms${req.url === '/modals' ? ' allow-modals' : ''}" allow="microphone 'none'" src="${workspaceOrigin}"></iframe>
      <iframe id="trusted" allow="microphone" src="${recorderOrigin}"></iframe>
      <script>window.results=[]; addEventListener('message',e=>results.push(e.data));</script>`);
  });
  shellOrigin = `http://localhost:${shellPort}`;
  browser = spawn('/opt/brave.com/brave/brave', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--use-fake-device-for-media-stream', '--remote-debugging-port=0', `--user-data-dir=${temp}/browser`, `${workspaceOrigin}/seed`], { stdio:['ignore','ignore','pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output=''; const timer=setTimeout(()=>reject(Error('Browser startup timed out')),20000); browser.stderr.on('data',d=>{output+=d; const match=output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if(match){clearTimeout(timer);resolve(match[1]);}}); browser.once('exit',()=>reject(Error('Browser exited'))); });
  ws = new WebSocket(endpoint); await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let sequence=0; const pending=new Map();
  ws.onmessage=e=>{const msg=JSON.parse(e.data), item=pending.get(msg.id); if(msg.method === 'Page.javascriptDialogOpening') dialogEvent=msg.params; if(item){pending.delete(msg.id); clearTimeout(item.timer); msg.error?item.reject(Error(msg.error.message)):item.resolve(msg.result);}};
  const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>reject(Error(`${method} timed out`)),20000);pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params,...sessionId?{sessionId}:{}}));});
  const target=(await call('Target.getTargets')).targetInfos.find(t=>t.type==='page');
  const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
  await call('Page.enable',{},sessionId);
  const evaluate=async expression=>{const v=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},sessionId);if(v.exceptionDetails)throw Error(v.exceptionDetails.text);return v.result.value;};
  for(let i=0;i<100;i++){if(await evaluate('document.body?.textContent').catch(()=>null)==='seeded')break;await new Promise(r=>setTimeout(r,50));}
  await call('Browser.setPermission',{permission:{name:'microphone'},setting:'granted',origin:shellOrigin,embeddedOrigin:recorderOrigin});
  await call('Page.navigate',{url:shellOrigin},sessionId);
  let result;
  for(let i=0;i<200;i++){result=await evaluate('window.results || []').catch(()=>[]);if(result.some(x=>x.kind==='workspace') && result.some(x=>x.kind==='recorder-ready') && recorderLoads)break;await new Promise(r=>setTimeout(r,50));}
  assert.equal(workspaceCookie,true,'SameSite=Lax workspace cookie must survive the same-site shell');
  const workspace=result.find(x=>x.kind==='workspace'); assert.ok(workspace?.parentBlocked,'workspace must not access shell DOM'); assert.equal(workspace.mic,'NotAllowedError','workspace microphone must be denied by Permissions Policy');
  assert.ok(result.some(x=>x.kind==='recorder-ready'),'trusted recorder must finish loading');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:90,y:12,button:'left',clickCount:1},sessionId);
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:90,y:12,button:'left',clickCount:1},sessionId);
  for(let i=0;i<200;i++){result=await evaluate('window.results');if(result.some(x=>x.kind==='record'))break;await new Promise(r=>setTimeout(r,50));}
  const record=result.find(x=>x.kind==='record'); assert.deepEqual(record,{kind:'record',trusted:true,fake:true,stopped:true},'trusted embedded capture must use fake audio and stop its track');
  assert.equal(result.some(x=>x.kind==='underlay'),false,'workspace overlay must not receive a click through the trusted surface');
  await new Promise(r=>setTimeout(r,500)); assert.equal(recorderLoads,1,'CSP must prevent the workspace from framing a second recorder');
  await evaluate("document.querySelector('#workspace').contentWindow.postMessage({kind:'compatibility'}, '*')");
  for(let i=0;i<100;i++){result=await evaluate('window.results');if(result.some(x=>x.kind==='dialog-result'))break;await new Promise(r=>setTimeout(r,50));}
  assert.deepEqual(result.find(x=>x.kind==='dialog-result'),{kind:'dialog-result',confirmed:false},'without allow-modals, existing workspace confirmations are silently denied');
  await call('Page.navigate',{url:`${shellOrigin}/modals`},sessionId);
  for(let i=0;i<200;i++){result=await evaluate('window.results || []').catch(()=>[]);if(result.some(x=>x.kind==='workspace') && result.some(x=>x.kind==='recorder-ready'))break;await new Promise(r=>setTimeout(r,50));}
  await evaluate("document.querySelector('#trusted').style.display='none'");
  await call('Input.dispatchMouseEvent',{type:'mousePressed',x:300,y:300,button:'left',clickCount:1},sessionId);
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:300,y:300,button:'left',clickCount:1},sessionId);
  await evaluate("document.querySelector('#trusted').style.display='block'");
  await evaluate("document.querySelector('#workspace').contentWindow.postMessage({kind:'compatibility'}, '*')");
  for(let i=0;i<100 && !dialogEvent;i++)await new Promise(r=>setTimeout(r,50));
  assert.equal(dialogEvent?.message,'Workspace dialog fixture','allow-modals permits workspace code to display a browser dialog over the trusted surface');
  await call('Page.handleJavaScriptDialog',{accept:false},sessionId);
  console.log('NV_P2B_EMBEDDED_BOUNDARY '+JSON.stringify({sameSiteCookie:true,workspaceParentBlocked:true,workspaceMicrophoneDenied:true,trustedFakeCapture:true,clickRedressBlocked:true,workspaceFramingDenied:true,workspaceConfirmSilentlyDenied:true,allowModalsPermitsWorkspaceDialogOverTrustedSurface:true}));
} finally {
  ws?.close(); await stopBrowser(browser); await Promise.all(servers.map(s=>new Promise(resolve=>s.close(resolve)))); await rm(temp,{recursive:true,force:true,maxRetries:8,retryDelay:200});
}

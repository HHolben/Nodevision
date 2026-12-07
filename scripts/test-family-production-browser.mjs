// Nodevision/scripts/test-family-production-browser.mjs
// Run authenticated family-editor transactions through the production persistence worker.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { stopBrowser } from './r1/stop-browser.mjs';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const thingDescription = process.argv[2] === '--thing-description';
const jsonEditor = process.argv[2] === '--json-editor';
const mtlEditor = process.argv[2] === '--mtl-editor';
const universalEditor = process.argv[2] === '--universal-editor';
if (process.argv.length > 3 || (process.argv[2] && !thingDescription && !jsonEditor && !mtlEditor && !universalEditor)) throw Error('Usage: node scripts/test-family-production-browser.mjs [--thing-description|--json-editor|--mtl-editor|--universal-editor]');
const temp = await fs.mkdtemp(path.join((await import('node:os')).tmpdir(), 'nv-r1-gox-app-')); process.env.NODEVISION_ROOT = temp;
let server, browser, ws;
try {
  await fs.mkdir(path.join(temp, 'Notebook'));
  await fs.writeFile(path.join(temp, 'Notebook', 'probe.txt'), 'original text');
  await fs.writeFile(path.join(temp, 'Notebook', 'probe.xml'), '<root>original</root>');
  await fs.writeFile(path.join(temp, 'Notebook', 'same.txt'), 'shared original');
  await fs.writeFile(path.join(temp, 'Notebook', 'same.xml'), '<root>original</root>');
  await fs.writeFile(path.join(temp, 'Notebook', 'bom.txt'), Buffer.from([0xef,0xbb,0xbf,65,13,10,66]));
  await fs.writeFile(path.join(temp, 'Notebook', 'invalid.txt'), Buffer.from([0xff,65]));
  await fs.writeFile(path.join(temp, 'Notebook', 'mixed.txt'), Buffer.from([65,13,10,66,10,67]));
  await fs.writeFile(path.join(temp, 'Notebook', 'probe.pgn'), '[Event "original"]');
  await fs.writeFile(path.join(temp, 'Notebook', 'replacement.pgn'), '[Event "original"]');
  await fs.writeFile(path.join(temp, 'Notebook', 'same-document.pgn'), '[Event "original"]');
  await fs.writeFile(path.join(temp, 'Notebook', 'pending-owner.pgn'), 'original words');
  await fs.writeFile(path.join(temp, 'Notebook', 'probe.geojson'), '{"type":"FeatureCollection","features":[]}');
  await fs.writeFile(path.join(temp, 'Notebook', 'probe.bin'), Buffer.from([1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'save.bin'), Buffer.from([1,2,3]), { mode:0o640 });
  await fs.writeFile(path.join(temp, 'Notebook', 'document.odt'), Buffer.from([0,1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'geo.kmz'), Buffer.from([0,1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'media.bin'), Buffer.from([1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'video.bin'), Buffer.from([1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'equation.bin'), 'x+y');
  await fs.writeFile(path.join(temp, 'Notebook', 'usd-text.bin'), '#usda 1.0\n');
  await fs.writeFile(path.join(temp, 'Notebook', 'usd-binary.bin'), Buffer.from([0,1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'gerber.bin'), 'G04 original*\nM02*\n');
  await fs.writeFile(path.join(temp, 'Notebook', 'sound.bin'), Buffer.from([1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'sound-record.bin'), Buffer.from([1,2,3]));
  await fs.writeFile(path.join(temp, 'Notebook', 'thing.td.json'), '{"title":"initial"}');
  await fs.writeFile(path.join(temp, 'Notebook', 'same-thing.td.json'), '{"title":"shared"}');
  await fs.writeFile(path.join(temp, 'Notebook', 'malformed.td.json'), '{broken');
  await fs.writeFile(path.join(temp, 'Notebook', 'universal.txt'), 'original');
  await fs.writeFile(path.join(temp, 'Notebook', 'same-universal.txt'), 'shared');
  await fs.writeFile(path.join(temp, 'Notebook', 'universal.bin'), Buffer.from([0, 1, 2]));
  await fs.writeFile(path.join(temp, 'Notebook', 'same-universal.bin'), Buffer.from([0, 1, 2]));
  await fs.writeFile(path.join(temp, 'Notebook', 'material.mtl'), 'newmtl original\nKd 0.1 0.2 0.3\n');
  await fs.writeFile(path.join(temp, 'Notebook', 'same-material.mtl'), 'newmtl shared\n');
  await fs.writeFile(path.join(temp, 'Notebook', 'graph.json'), '{"name":"original"}');
  await fs.writeFile(path.join(temp, 'Notebook', 'same-graph.json'), '{"name":"shared"}');
  await fs.writeFile(path.join(temp, 'Notebook', 'malformed.json'), '{broken');
  const { default: createApp } = await import('../ApplicationSystem/server.mjs');
  const app = await createApp({ runtimeRoot:temp, applicationSystemRoot:path.join(repo,'ApplicationSystem'), nodeModulesDir:path.join(repo,'ApplicationSystem/node_modules'), host:'127.0.0.1', port:0 });
  server = http.createServer(app); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  browser = spawn('chromium', ['--headless','--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=0',`--user-data-dir=${temp}/browser`,'about:blank'], { stdio:['ignore','ignore','pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output=''; const timer=setTimeout(() => reject(Error('Chromium endpoint timeout')),20000); browser.stderr.on('data',data => { output += data; const match=output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if(match){clearTimeout(timer);resolve(match[1]);} }); browser.on('exit',()=>reject(Error('Chromium exited'))); });
  ws = new WebSocket(endpoint); await new Promise((resolve,reject) => { ws.onopen=resolve; ws.onerror=reject; });
  let seq=0; const pending=new Map(); ws.onmessage=event => { const message=JSON.parse(event.data), request=pending.get(message.id); if(!request){ if(message.method==='Runtime.consoleAPICalled' && message.params.args[0]?.value==='R1_FAMILY_CHECK') console.log('R1_FAMILY_CHECK '+message.params.args[1]?.value); if(message.method==='Page.javascriptDialogOpening') console.error('Unexpected browser dialog: '+message.params.message); return; } pending.delete(message.id); message.error ? request.reject(Error(message.error.message)) : request.resolve(message.result); };
  const call=(method,params={},sessionId) => new Promise((resolve,reject) => { const id=++seq, timer=setTimeout(()=>{pending.delete(id);reject(Error(`${method} timeout`));},210000); pending.set(id,{ resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);} }); ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})); });
  const target=(await call('Target.getTargets')).targetInfos.find(item=>item.type==='page'); const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
  await call('Runtime.enable',{},sessionId); await call('Page.enable',{},sessionId);
  await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
  for(let i=0;i<200;i++){const result=await call('Runtime.evaluate',{expression:"location.origin !== 'null' && document.readyState === 'complete'",returnByValue:true},sessionId);if(result.result?.value)break;await new Promise(resolve=>setTimeout(resolve,50));}
  const expression=await fs.readFile(new URL(thingDescription ? './td-persistence-browser.mjs' : jsonEditor ? './json-persistence-browser.mjs' : mtlEditor ? './mtl-persistence-browser.mjs' : universalEditor ? './universal-persistence-browser.mjs' : './family-persistence-browser.mjs',import.meta.url),'utf8');
  const result=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true},sessionId);
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  if (!thingDescription && !jsonEditor && !mtlEditor && !universalEditor) {
    assert.ok((await fs.readFile(path.join(temp, 'Notebook', 'probe.xml'), 'utf8')).includes('external'));
    assert.equal((await fs.stat(path.join(temp, 'Notebook', 'save.bin'))).mode & 0o777, 0o640);
  }
  console.log((thingDescription ? 'R1_TD_PRODUCTION ' : jsonEditor ? 'R1_JSON_PRODUCTION ' : mtlEditor ? 'R1_MTL_PRODUCTION ' : universalEditor ? 'R1_UNIVERSAL_PRODUCTION ' : 'R1_FAMILY_PRODUCTION ')+JSON.stringify(result.result.value));
} finally {
  ws?.close(); await stopBrowser(browser); server?.closeAllConnections();
  if(server?.listening)await new Promise(resolve=>server.close(resolve));
  await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}

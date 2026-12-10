// Nodevision/scripts/test-wav-production-browser.mjs
// Run an authenticated WAV editing transaction through the production server and isolated persistence worker.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { pcmWav } from './wav-w4a-fixtures.mjs';
import { stopBrowser } from './r1/stop-browser.mjs';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = await fs.mkdtemp('/tmp/nv-r1-wav-app-'); process.env.NODEVISION_ROOT = temp;
let server, browser, ws;
try {
  await fs.mkdir(path.join(temp, 'Notebook'));
  const file = path.join(temp, 'Notebook', 'probe.wav'), original = path.join(temp, 'original.wav');
  const fixture = pcmWav({ channels:2 }); await fs.writeFile(file, fixture); await fs.writeFile(original, fixture);
  const fixtureRate = Number(process.env.NV_WAV_TEST_SOURCE_RATE || 48000);
  const released = path.join(temp, 'released.wav'), releasedBytes = process.env.NV_WAV_RELEASED_FIXTURE ? await fs.readFile(process.env.NV_WAV_RELEASED_FIXTURE) : pcmWav({ frames: 1000, rate: fixtureRate, mode: fixtureRate === 48000 ? 'spike' : 'tone' }); await fs.writeFile(released, releasedBytes);
  const releasedView = new DataView(releasedBytes.buffer, releasedBytes.byteOffset, releasedBytes.byteLength), releasedFrames = releasedView.getUint32(40, true) / releasedView.getUint16(32, true);
  const noManifest = process.env.NV_WAV_RELEASED_NO_MANIFEST === '1', releasedRate = releasedView.getUint32(24, true), importedFrames = Math.round(releasedFrames * 48000 / releasedRate);
  if (!Number.isSafeInteger(releasedFrames) || !releasedFrames || ![1, 2].includes(releasedView.getUint16(22, true)) || ![24000, 48000].includes(releasedRate)) throw Error('Expected a bounded mono or stereo 24/48 kHz PCM fixture.');
  const sourceHash = createHash('sha256').update(releasedBytes).digest('hex'), manifestFile = path.join(temp, 'source-manifest.json'), wrongManifest = path.join(temp, 'wrong-manifest.json');
  if (process.env.NV_WAV_RELEASED_MANIFEST) await fs.copyFile(process.env.NV_WAV_RELEASED_MANIFEST, manifestFile);
  else await fs.writeFile(manifestFile, JSON.stringify({ version: 1, kind: 'nodevision.scope-wav-conversion', wavSha256: sourceHash, units: 'V', unitsPerFullScale: 5, acquisitionId: 'fake-scope' }));
  if (process.env.NV_WAV_TEST_DEEP_BOUNDARY === '1') { let boundary=1;for(let i=0;i<30;i++)boundary={child:boundary};const originalManifest=JSON.parse(await fs.readFile(manifestFile,'utf8'));await fs.writeFile(manifestFile,JSON.stringify({...originalManifest,extra:boundary})); }
  await fs.writeFile(wrongManifest, JSON.stringify({ version: 1, kind: 'nodevision.scope-wav-conversion', wavSha256: '0'.repeat(64) }));
  let deepValue=1;for(let i=0;i<33;i++)deepValue={child:deepValue};const complexSourcePath=path.join(temp,'complex-source-manifest.json');await fs.writeFile(complexSourcePath,JSON.stringify({...JSON.parse(await fs.readFile(manifestFile,'utf8')),extra:deepValue}));
  const downloads = path.join(temp, 'downloads'); await fs.mkdir(downloads);
  const exec = promisify(execFile); await fs.chmod(file, 0o640); await exec('setfacl', ['-m','u:12345:r--',file]);
  await exec('python3', ['-c', "import os,sys; os.setxattr(sys.argv[1], b'user.nv_r1', b'fixture')", file]);
  const acl = (await exec('getfacl', ['-cpn', file])).stdout, mode = (await fs.stat(file)).mode & 0o7777;
  const { default: createApp } = await import('../ApplicationSystem/server.mjs');
  const app = await createApp({ runtimeRoot:temp, applicationSystemRoot:path.join(repo,'ApplicationSystem'), nodeModulesDir:path.join(repo,'ApplicationSystem/node_modules'), host:'127.0.0.1', port:0 });
  server = http.createServer(app); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  browser = spawn('chromium', ['--headless','--disable-gpu','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required','--remote-debugging-port=0',`--user-data-dir=${temp}/browser`,'about:blank'], { stdio:['ignore','ignore','pipe'] });
  const endpoint = await new Promise((resolve, reject) => { let output=''; const timer=setTimeout(() => reject(Error('Chromium endpoint timeout')),20000); browser.stderr.on('data',data => { output += data; const match=output.match(/DevTools listening on (ws:\/\/[^\s]+)/); if(match){clearTimeout(timer);resolve(match[1]);} }); browser.on('exit',()=>reject(Error('Chromium exited'))); });
  ws = new WebSocket(endpoint); await new Promise((resolve,reject) => { ws.onopen=resolve; ws.onerror=reject; });
  let seq=0; const pending=new Map(); ws.onmessage=event => { const message=JSON.parse(event.data), request=pending.get(message.id); if(!request)return; pending.delete(message.id); message.error ? request.reject(Error(message.error.message)) : request.resolve(message.result); };
  const call=(method,params={},sessionId) => new Promise((resolve,reject) => { const id=++seq, timer=setTimeout(()=>{pending.delete(id);reject(Error(`${method} timeout`));},90000); pending.set(id,{ resolve:value=>{clearTimeout(timer);resolve(value);},reject:error=>{clearTimeout(timer);reject(error);} }); ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})); });
  const target=(await call('Target.getTargets')).targetInfos.find(item=>item.type==='page'); const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
  await call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads});
  await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
  for(let i=0;i<200;i++){const result=await call('Runtime.evaluate',{expression:"location.origin !== 'null' && document.readyState === 'complete'",returnByValue:true},sessionId);if(result.result?.value)break;await new Promise(resolve=>setTimeout(resolve,50));}
  const expression=await fs.readFile(new URL('./wav-persistence-browser.mjs',import.meta.url),'utf8');
  await call('Runtime.evaluate',{expression:`window.__nvImportedFrames=${importedFrames};window.__nvNoImportManifest=${noManifest}`},sessionId);
  if(process.env.NV_WAV_VISUAL_SCREENSHOT)await call('Runtime.evaluate',{expression:'window.__nvWavVisualCapture=true'},sessionId);
  const evaluation=call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true},sessionId);evaluation.catch(()=>{});
  if(process.env.NV_WAV_VISUAL_SCREENSHOT){let ready=false;for(let i=0;i<400&&!ready;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvWavVisualReady)',returnByValue:true},sessionId);ready=Boolean(state.result?.value);if(!ready)await new Promise(resolve=>setTimeout(resolve,50));}if(!ready)throw Error('WAV visual capture timed out');const shot=await call('Page.captureScreenshot',{},sessionId);await fs.writeFile(process.env.NV_WAV_VISUAL_SCREENSHOT,Buffer.from(shot.data,'base64'));await call('Runtime.evaluate',{expression:'window.__nvWavVisualResume()'},sessionId);}
  let importReady=false; for(let i=0;i<400&&!importReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvWavImportReady)',returnByValue:true},sessionId);importReady=Boolean(state.result?.value);if(!importReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!importReady)throw Error('WAV import fixture did not become ready');
  const root=await call('DOM.getDocument',{},sessionId), input=await call('DOM.querySelector',{nodeId:root.root.nodeId,selector:'[data-wav-action="import"]'},sessionId);
  const manifestInput=await call('DOM.querySelector',{nodeId:root.root.nodeId,selector:'[data-wav-action="import-manifest-file"]'},sessionId);
  if (!noManifest) await call('DOM.setFileInputFiles',{nodeId:manifestInput.nodeId,files:[manifestFile]},sessionId);
  await call('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[released]},sessionId);
  if (!noManifest) {
  let manifestReady=false; for(let i=0;i<400&&!manifestReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvImportManifestReady)',returnByValue:true},sessionId);manifestReady=Boolean(state.result?.value);if(!manifestReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!manifestReady)throw Error('WAV import manifest fixture did not become ready');
  const point=(await call('Runtime.evaluate',{expression:"(()=>{const e=document.querySelector('[data-wav-action=\"import-manifest-export\"]');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()",returnByValue:true},sessionId)).result.value;
  await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point},sessionId); await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point},sessionId);

  }
  let denyReady=false; for(let i=0;i<400&&!denyReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvWavDenyReady)',returnByValue:true},sessionId);denyReady=Boolean(state.result?.value);if(!denyReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!denyReady)throw Error('WAV declined-import fixture did not become ready');
  await call('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[released]},sessionId);
  if (!noManifest) {
  let complexSourceReady=false; for(let i=0;i<400&&!complexSourceReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvWavComplexSourceReady)',returnByValue:true},sessionId);complexSourceReady=Boolean(state.result?.value);if(!complexSourceReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!complexSourceReady)throw Error('WAV complex-source fixture did not become ready');
  await call('DOM.setFileInputFiles',{nodeId:manifestInput.nodeId,files:[complexSourcePath]},sessionId); await call('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[released]},sessionId);
  let mismatchReady=false; for(let i=0;i<400&&!mismatchReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvWavMismatchReady)',returnByValue:true},sessionId);mismatchReady=Boolean(state.result?.value);if(!mismatchReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!mismatchReady)throw Error('WAV mismatched-manifest fixture did not become ready');
  await call('DOM.setFileInputFiles',{nodeId:manifestInput.nodeId,files:[wrongManifest]},sessionId); await call('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[released]},sessionId);
  let manifestStale=false; for(let i=0;i<400&&!manifestStale;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvManifestStaleReady)',returnByValue:true},sessionId);manifestStale=Boolean(state.result?.value);if(!manifestStale)await new Promise(resolve=>setTimeout(resolve,50));} if(!manifestStale)throw Error('WAV stale-manifest fixture did not become ready');
  const clickManifest = async () => { const point=(await call('Runtime.evaluate',{expression:"(()=>{const e=document.querySelector('[data-wav-action=\"import-manifest-export\"]');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()",returnByValue:true},sessionId)).result.value; await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point},sessionId); await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point},sessionId); };
  await clickManifest();
  let manifestRedo=false; for(let i=0;i<400&&!manifestRedo;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvManifestRedoReady)',returnByValue:true},sessionId);manifestRedo=Boolean(state.result?.value);if(!manifestRedo)await new Promise(resolve=>setTimeout(resolve,50));} if(!manifestRedo)throw Error('WAV redo-manifest fixture did not become ready');
  await clickManifest();
  let secondImport=false; for(let i=0;i<400&&!secondImport;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvSecondImportReady)',returnByValue:true},sessionId);secondImport=Boolean(state.result?.value);if(!secondImport)await new Promise(resolve=>setTimeout(resolve,50));} if(!secondImport)throw Error('WAV second-import fixture did not become ready');
  await call('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[released]},sessionId);
  let secondStale=false; for(let i=0;i<400&&!secondStale;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvSecondManifestStaleReady)',returnByValue:true},sessionId);secondStale=Boolean(state.result?.value);if(!secondStale)await new Promise(resolve=>setTimeout(resolve,50));} if(!secondStale)throw Error('WAV second-import manifest fixture did not become ready');
  await clickManifest();
  let manifestUndo=false; for(let i=0;i<400&&!manifestUndo;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvManifestUndoReady)',returnByValue:true},sessionId);manifestUndo=Boolean(state.result?.value);if(!manifestUndo)await new Promise(resolve=>setTimeout(resolve,50));} if(!manifestUndo)throw Error('WAV undo-manifest fixture did not become ready');
  await clickManifest();
  let failureImport=false; for(let i=0;i<400&&!failureImport;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvFailureImportReady)',returnByValue:true},sessionId);failureImport=Boolean(state.result?.value);if(!failureImport)await new Promise(resolve=>setTimeout(resolve,50));} if(!failureImport)throw Error('WAV preview-failure import fixture did not become ready');
  await call('DOM.setFileInputFiles',{nodeId:manifestInput.nodeId,files:[manifestFile]},sessionId); await call('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[released]},sessionId);
  let failureManifest=false; for(let i=0;i<400&&!failureManifest;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvFailureManifestReady)',returnByValue:true},sessionId);failureManifest=Boolean(state.result?.value);if(!failureManifest)await new Promise(resolve=>setTimeout(resolve,50));} if(!failureManifest)throw Error('WAV preview-failure manifest fixture did not become ready');
  await clickManifest();
  let asyncImport=false; for(let i=0;i<400&&!asyncImport;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvAsyncFailureImportReady)',returnByValue:true},sessionId);asyncImport=Boolean(state.result?.value);if(!asyncImport)await new Promise(resolve=>setTimeout(resolve,50));} if(!asyncImport)throw Error('WAV asynchronous preview-failure fixture did not become ready');
  await call('DOM.setFileInputFiles',{nodeId:manifestInput.nodeId,files:[manifestFile]},sessionId); await call('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[released]},sessionId);
  let asyncManifest=false; for(let i=0;i<400&&!asyncManifest;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvAsyncFailureManifestReady)',returnByValue:true},sessionId);asyncManifest=Boolean(state.result?.value);if(!asyncManifest)await new Promise(resolve=>setTimeout(resolve,50));} if(!asyncManifest)throw Error('WAV asynchronous preview-failure manifest fixture did not become ready');
  await clickManifest();
  }
  let concurrentReady=false; for(let i=0;i<400&&!concurrentReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvConcurrentImportReady)',returnByValue:true},sessionId);concurrentReady=Boolean(state.result?.value);if(!concurrentReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!concurrentReady)throw Error('WAV overlapping-import fixture did not become ready');
  await call('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[released]},sessionId); await call('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[released]},sessionId);
  if (!noManifest) {
  let invalidReady=false; for(let i=0;i<400&&!invalidReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvReattachInvalidReady)',returnByValue:true},sessionId);invalidReady=Boolean(state.result?.value);if(!invalidReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!invalidReady)throw Error('WAV invalid-manifest fixture did not become ready');
  const invalidOutputPath=path.join(temp,'invalid-destination-manifest.json'), oversizedOutputPath=path.join(temp,'oversized-destination-manifest.json'), unsupportedOutputPath=path.join(temp,'unsupported-destination-manifest.json'), complexOutputPath=path.join(temp,'complex-destination-manifest.json'); await fs.writeFile(invalidOutputPath,'{invalid'); await fs.writeFile(oversizedOutputPath,'x'.repeat(256*1024+1)); await fs.writeFile(unsupportedOutputPath,JSON.stringify({version:1,kind:'nodevision.wav-import',wavSha256:'0'.repeat(64),sourceSha256:'0'.repeat(64),sourceManifest:{version:2,kind:'nodevision.scope-wav-conversion',wavSha256:'0'.repeat(64)}})); await fs.writeFile(complexOutputPath,JSON.stringify({version:1,kind:'nodevision.wav-import',wavSha256:'0'.repeat(64),sourceSha256:'0'.repeat(64),sourceManifest:{version:1,kind:'nodevision.scope-wav-conversion',wavSha256:'0'.repeat(64)},extra:deepValue}));
  const reopenedRoot=await call('DOM.getDocument',{},sessionId), attach=await call('DOM.querySelector',{nodeId:reopenedRoot.root.nodeId,selector:'[data-wav-action="import-manifest-attach"]'},sessionId);
  await call('DOM.setFileInputFiles',{nodeId:attach.nodeId,files:[invalidOutputPath]},sessionId);
  let oversizedReady=false; for(let i=0;i<400&&!oversizedReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvReattachOversizedReady)',returnByValue:true},sessionId);oversizedReady=Boolean(state.result?.value);if(!oversizedReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!oversizedReady)throw Error('WAV oversized-manifest fixture did not become ready');
  await call('DOM.setFileInputFiles',{nodeId:attach.nodeId,files:[oversizedOutputPath]},sessionId);
  let complexReady=false; for(let i=0;i<400&&!complexReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvReattachComplexReady)',returnByValue:true},sessionId);complexReady=Boolean(state.result?.value);if(!complexReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!complexReady)throw Error('WAV complex-manifest fixture did not become ready');
  await call('DOM.setFileInputFiles',{nodeId:attach.nodeId,files:[complexOutputPath]},sessionId);
  let unsupportedReady=false; for(let i=0;i<400&&!unsupportedReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvReattachUnsupportedReady)',returnByValue:true},sessionId);unsupportedReady=Boolean(state.result?.value);if(!unsupportedReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!unsupportedReady)throw Error('WAV unsupported-manifest fixture did not become ready');
  await call('DOM.setFileInputFiles',{nodeId:attach.nodeId,files:[unsupportedOutputPath]},sessionId);
  let mismatchReady=false; for(let i=0;i<400&&!mismatchReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvReattachMismatchReady)',returnByValue:true},sessionId);mismatchReady=Boolean(state.result?.value);if(!mismatchReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!mismatchReady)throw Error('WAV reopened-manifest fixture did not become ready');
  const outputPath=path.join(downloads,'nodevision-wav-import-manifest.json'); let outputManifest; for(let i=0;i<200&&!outputManifest;i++){try{outputManifest=JSON.parse(await fs.readFile(outputPath,'utf8'));}catch{await new Promise(resolve=>setTimeout(resolve,25));}}
  if(!outputManifest)throw Error('Exported destination manifest did not appear');
  const wrongOutputPath=path.join(temp,'wrong-destination-manifest.json'); await fs.writeFile(wrongOutputPath,JSON.stringify({...outputManifest,wavSha256:'0'.repeat(64)}));
  await call('DOM.setFileInputFiles',{nodeId:attach.nodeId,files:[wrongOutputPath]},sessionId);
  let delayReady=false; for(let i=0;i<400&&!delayReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvReattachDelayReady)',returnByValue:true},sessionId);delayReady=Boolean(state.result?.value);if(!delayReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!delayReady)throw Error('WAV delayed-manifest fixture did not become ready');
  await call('DOM.setFileInputFiles',{nodeId:attach.nodeId,files:[outputPath]},sessionId);
  let digestReady=false; for(let i=0;i<400&&!digestReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvReattachDigestReady)',returnByValue:true},sessionId);digestReady=Boolean(state.result?.value);if(!digestReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!digestReady)throw Error('WAV delayed-manifest-hash fixture did not become ready');
  await call('DOM.setFileInputFiles',{nodeId:attach.nodeId,files:[outputPath]},sessionId);
  let attachReady=false; for(let i=0;i<400&&!attachReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvReattachReady)',returnByValue:true},sessionId);attachReady=Boolean(state.result?.value);if(!attachReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!attachReady)throw Error('WAV matching-manifest fixture did not become ready');
  await call('DOM.setFileInputFiles',{nodeId:attach.nodeId,files:[outputPath]},sessionId);
  let concurrentManifest=false; for(let i=0;i<400&&!concurrentManifest;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvConcurrentManifestReady)',returnByValue:true},sessionId);concurrentManifest=Boolean(state.result?.value);if(!concurrentManifest)await new Promise(resolve=>setTimeout(resolve,50));} if(!concurrentManifest)throw Error('WAV overlapping-manifest fixture did not become ready');
  const olderOutputPath=path.join(temp,'older-destination-manifest.json'), newerOutputPath=path.join(temp,'newer-destination-manifest.json'); await fs.writeFile(olderOutputPath,JSON.stringify({...outputManifest,testSelection:'older'})); await fs.writeFile(newerOutputPath,JSON.stringify({...outputManifest,testSelection:'newer'}));
  await call('DOM.setFileInputFiles',{nodeId:attach.nodeId,files:[olderOutputPath]},sessionId); await call('DOM.setFileInputFiles',{nodeId:attach.nodeId,files:[newerOutputPath]},sessionId);
  let exportReady=false; for(let i=0;i<400&&!exportReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvReattachExportReady)',returnByValue:true},sessionId);exportReady=Boolean(state.result?.value);if(!exportReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!exportReady)throw Error('WAV reattached-manifest export fixture did not become ready');
  const exportPoint=(await call('Runtime.evaluate',{expression:"(()=>{const e=document.querySelector('[data-wav-action=\"import-manifest-export\"]');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()",returnByValue:true},sessionId)).result.value;
  await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...exportPoint},sessionId); await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...exportPoint},sessionId);
  let concurrentDigest=false; for(let i=0;i<400&&!concurrentDigest;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvConcurrentDigestReady)',returnByValue:true},sessionId);concurrentDigest=Boolean(state.result?.value);if(!concurrentDigest)await new Promise(resolve=>setTimeout(resolve,50));} if(!concurrentDigest)throw Error('WAV overlapping-manifest-hash fixture did not become ready');
  await call('DOM.setFileInputFiles',{nodeId:attach.nodeId,files:[olderOutputPath]},sessionId);
  let olderDigest=false; for(let i=0;i<400&&!olderDigest;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvReleaseOlderOrdinaryDigest)',returnByValue:true},sessionId);olderDigest=Boolean(state.result?.value);if(!olderDigest)await new Promise(resolve=>setTimeout(resolve,50));} if(!olderDigest)throw Error('WAV older manifest hash was not held');
  await call('DOM.setFileInputFiles',{nodeId:attach.nodeId,files:[newerOutputPath]},sessionId);
  let digestExport=false; for(let i=0;i<400&&!digestExport;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvDigestExportReady)',returnByValue:true},sessionId);digestExport=Boolean(state.result?.value);if(!digestExport)await new Promise(resolve=>setTimeout(resolve,50));} if(!digestExport)throw Error('WAV overlapping-hash export fixture did not become ready');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...exportPoint},sessionId); await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...exportPoint},sessionId);
  const reopenedImport=await call('DOM.querySelector',{nodeId:reopenedRoot.root.nodeId,selector:'[data-wav-action="import"]'},sessionId), reopenedSourceManifest=await call('DOM.querySelector',{nodeId:reopenedRoot.root.nodeId,selector:'[data-wav-action="import-manifest-file"]'},sessionId);
  for(let branch=1;branch<=3;branch++) {
    if(branch===3){let ready=false;for(let i=0;i<400&&!ready;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvBranchReattachReady)',returnByValue:true},sessionId);ready=Boolean(state.result?.value);if(!ready)await new Promise(resolve=>setTimeout(resolve,50));}if(!ready)throw Error('WAV branch reattachment fixture did not become ready');await call('DOM.setFileInputFiles',{nodeId:attach.nodeId,files:[newerOutputPath]},sessionId);}
    let ready=false;for(let i=0;i<400&&!ready;i++){const state=await call('Runtime.evaluate',{expression:`window.__nvBranchImportReady===${branch}`,returnByValue:true},sessionId);ready=Boolean(state.result?.value);if(!ready)await new Promise(resolve=>setTimeout(resolve,50));}if(!ready)throw Error('WAV branch import fixture did not become ready');
    await call('DOM.setFileInputFiles',{nodeId:reopenedSourceManifest.nodeId,files:[manifestFile]},sessionId); await call('DOM.setFileInputFiles',{nodeId:reopenedImport.nodeId,files:[released]},sessionId);
  }
  let branchExport=false;for(let i=0;i<400&&!branchExport;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvBranchExportReady)',returnByValue:true},sessionId);branchExport=Boolean(state.result?.value);if(!branchExport)await new Promise(resolve=>setTimeout(resolve,50));}if(!branchExport)throw Error('WAV branch export fixture did not become ready');
  await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...exportPoint},sessionId); await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...exportPoint},sessionId);
  }
  let staleReady=false; for(let i=0;i<400&&!staleReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvWavStaleReady)',returnByValue:true},sessionId);staleReady=Boolean(state.result?.value);if(!staleReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!staleReady)throw Error('WAV stale-owner fixture did not become ready');
  const nextRoot=await call('DOM.getDocument',{},sessionId), nextInput=await call('DOM.querySelector',{nodeId:nextRoot.root.nodeId,selector:'[data-wav-action="import"]'},sessionId);
  await call('DOM.setFileInputFiles',{nodeId:nextInput.nodeId,files:[released]},sessionId);
  let appendReady=false; for(let i=0;i<400&&!appendReady;i++){const state=await call('Runtime.evaluate',{expression:'Boolean(window.__nvWavAppendReady)',returnByValue:true},sessionId);appendReady=Boolean(state.result?.value);if(!appendReady)await new Promise(resolve=>setTimeout(resolve,50));} if(!appendReady)throw Error('WAV append fixture did not become ready');
  const appendRoot=await call('DOM.getDocument',{},sessionId), appendInput=await call('DOM.querySelector',{nodeId:appendRoot.root.nodeId,selector:'[data-wav-action="import"]'},sessionId);
  await call('DOM.setFileInputFiles',{nodeId:appendInput.nodeId,files:[released]},sessionId);
  const result=await evaluation;
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  if (!noManifest) {
    const outputManifest=JSON.parse(await fs.readFile(path.join(downloads,'nodevision-wav-import-manifest.json'),'utf8'));
    assert.equal(outputManifest.sourceSha256,sourceHash); assert.equal(outputManifest.sourceManifest.wavSha256,sourceHash);
    if (outputManifest.sourceManifest.kind === 'nodevision.microphone-wav-acquisition') assert.ok(['none', 'stereo-average', 'stereo-left', 'stereo-right'].includes(outputManifest.sourceManifest.channelConversion));
    else assert.equal(outputManifest.sourceManifest.unitsPerFullScale,5);
    assert.equal(outputManifest.wavSha256,result.result.value.importedHash); assert.equal(outputManifest.startFrame,0); assert.equal(outputManifest.endFrame,importedFrames);
    assert.equal(outputManifest.sourceSampleRate,releasedRate); assert.equal(outputManifest.destinationSampleRate,48000);
    assert.equal(outputManifest.resampling === 'none',releasedRate === 48000);
  }
  const python="import json,struct,sys,wave\ndef read(p):\n w=wave.open(p,'rb'); n=w.getnframes(); return w.getnchannels(),w.getframerate(),n,struct.unpack('<'+'h'*(n*w.getnchannels()),w.readframes(n))\nc,r,n,s=read(sys.argv[1]); _,_,_,o=read(sys.argv[2]); print(json.dumps({'channels':c,'rate':r,'frames':n,'changed':sum(s[i]!=o[i] for i in range(0,len(s),2)),'unmapped_equal':s[1::2]==o[1::2]}))";
  const decoded=JSON.parse((await exec('python3',['-c',python,file,original])).stdout);
  if(decoded.channels!==2 || decoded.rate!==48000 || decoded.frames!==4800 || !decoded.changed || !decoded.unmapped_equal)throw Error('Independent WAV decode did not match expected samples');
  assert.equal((await exec('getfacl', ['-cpn', file])).stdout, acl); assert.equal((await fs.stat(file)).mode & 0o7777, mode);
  assert.equal((await exec('python3', ['-c', "import os,sys; print(os.getxattr(sys.argv[1],b'user.nv_r1').decode())",file])).stdout.trim(),'fixture');
  console.log('R1_WAV_PRODUCTION '+JSON.stringify({ ...result.result.value, independentDecode:decoded }));
} finally {
  ws?.close(); await stopBrowser(browser); server?.closeAllConnections();
  if(server?.listening)await new Promise(resolve=>server.close(resolve));
  await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}

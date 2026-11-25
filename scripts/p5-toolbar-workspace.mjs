// Run against a disposable Nodevision runtime, with its actual toolbar, editor host and save API.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {gzipSync} from 'node:zlib';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const temp=await fs.mkdtemp('/tmp/nv-midi-app-');
process.env.NODEVISION_ROOT=temp;
const notes=(count)=>{const e=[];for(let i=0;i<count;i++)e.push(i?24:0,144,60+i%12,75,24,128,60+i%12,25);e.push(0x8f,0,255,47,0);return e};
const track=e=>[77,84,114,107,e.length>>>24,(e.length>>>16)&255,(e.length>>>8)&255,e.length&255,...e];
const fixture=count=>Buffer.from([77,84,104,100,0,0,0,6,0,1,0,2,1,224,...track(notes(count)),...track([0,255,3,5,104,101,108,108,111,0,176,7,100,0,255,47,0])]);
const denseFixture=()=>{const events=[0,255,81,3,7,161,32,0,255,88,4,4,2,24,8,0,192,5,0,176,7,100,0,240,3,125,1,247,0,255,127,2,12,34];for(let chord=0;chord<100;chord++){for(let j=0;j<10;j++)events.push(chord&&j===0?24:0,144,60+j,60+j);for(let j=0;j<10;j++)events.push(j===0?24:0,128,60+j,20+j)}events.push(0x8f,0,255,47,0);return Buffer.from([77,84,104,100,0,0,0,6,0,1,0,2,1,224,...track(events),...track([0,145,67,35,96,129,67,42,0,255,47,0])])};
await fs.mkdir(path.join(temp,'Notebook'),{recursive:true});
for(const n of [100,1000,10000,50000])await fs.writeFile(path.join(temp,'Notebook',`midi-${n}.mid`),fixture(n));
await fs.writeFile(path.join(temp,'Notebook','midi-dense.mid'),denseFixture());
await fs.writeFile(path.join(temp,'Notebook','fixture.txt'),'Activation benchmark text.');
await fs.writeFile(path.join(temp,'Notebook','fixture.html'),'<p>Activation benchmark HTML.</p>');
await fs.writeFile(path.join(temp,'Notebook','fixture.png'),Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aWQAAAAASUVORK5CYII=','base64'));
const {pcmWav}=await import('./wav-w4a-fixtures.mjs');
for(const n of [100000,1000000,5000000]) await fs.writeFile(path.join(temp,'Notebook',`p2-${n}.wav`),pcmWav({frames:n,channels:2}));
const {default:createApp}=await import('../ApplicationSystem/server.mjs');
const app=await createApp({runtimeRoot:temp,applicationSystemRoot:path.join(repo,'ApplicationSystem'),nodeModulesDir:path.join(repo,'ApplicationSystem/node_modules'),host:'127.0.0.1',port:0});
const baselineFiles=new Map([
 ['/panels/workspaceParts/workspaceActiveTracking.mjs',s=>s.replace(/    \/\/ A tab's own click handler activates the requested tab\.[\s\S]*?    if \(target\?\.closest\?\.\("\.nv-panel-tab"\)\) return;\n/,'')],
 ['/panels/workspaceParts/workspaceActivePanels.mjs',s=>s.replace(/    const host = activeTab\.contentElement[\s\S]*?return cell;\n    activatePanelTab/,'    activatePanelTab')],
 ['/panels/panelTabContext.mjs',s=>s.replace('  if (host?.__nvMidiEditorContext && window.__nvActivateGraphicalEditorHost?.(host, { fromTabContext: true })) return;\n','')],
 ['/ToolbarCallbacks/edit/hyperlinkSelection.mjs',s=>s.replace('  if (Object.entries(next).some(([key, value]) => window.NodevisionState[key] !== value)) updateToolbarState(next);','  updateToolbarState(next);')],
 ['/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditor.mjs',s=>s.replace(`  resizeHandler = () => {
    if (!midiRoot?.isConnected) return;
    if (activeMidiInstance !== instanceToken) { needsForegroundLayout = true; return; }
    const hostWidth = rendererDiv?.parentElement?.clientWidth || midiRoot.clientWidth || 800;
    if (Math.max(360, hostWidth - 24) !== scoreWidth) renderSheetMusic();
    else if (editorAreaDiv.clientHeight !== lastViewportHeight) renderVisibleSystems();
  };`,`  resizeHandler = () => {
    if (activeMidiInstance === instanceToken && midiRoot?.isConnected) renderSheetMusic();
  };`)],
]);
const instruments = new Map([
 ['/PanelInstances/Common/Waveform/Wav/DecodeWav.mjs','decodeWav'],
 ['/PanelInstances/Common/Waveform/Reduction.mjs','reduceWaveform'],
 ['/PanelInstances/Common/Waveform/Layers/WaveformLayers.mjs','createWaveformLayers'],
 ['/PanelInstances/Common/Waveform/Viewport/Viewport.mjs','createWaveformViewport'],
 ['/panels/createToolbar.mjs','updateToolbarState']
]);
const server=http.createServer(async(req,res)=>{const pathname=new URL(req.url,'http://localhost').pathname;
if(process.env.NV_P5_LAYER_PROBE==='1' && pathname==='/PanelInstances/InfoPanels/SVGLayersPanel.mjs') {
 let source=await fs.readFile(path.join(repo,'ApplicationSystem/public',pathname),'utf8');
 source=source.replace('export async function setupPanel(', 'async function __p5_layers_setup(');
 source=source.replace('const providers = collectProviders(instanceVars);', "const __p5_discoveryStart=performance.now(); const providers = collectProviders(instanceVars); window.__p2?.push({name:'layersDiscovery',start:__p5_discoveryStart,ms:performance.now()-__p5_discoveryStart});");
 source=source.replace('const maybeCleanup = provider.attachHost(host);', "const __p5_attachStart=performance.now(); const maybeCleanup = provider.attachHost(host); window.__p2?.push({name:'layersAttach',provider:provider.id,start:__p5_attachStart,ms:performance.now()-__p5_attachStart});");
 source += `\nexport function setupPanel(...args) { const start=performance.now(); try { return __p5_layers_setup(...args); } finally { window.__p2?.push({name:'layersSetup',start,ms:performance.now()-start}); } }\n`;
 res.setHeader('Content-Type','text/javascript');return res.end(source);
}
const name=instruments.get(pathname);if(name && process.env.NV_P5_PLAIN !== '1'){let source=await fs.readFile(path.join(repo,'ApplicationSystem/public',new URL(req.url,'http://localhost').pathname),'utf8');const original='export function '+name+'(';if(!source.includes(original)){res.statusCode=500;return res.end('instrumentation failed')};source=source.replace(original,'function __p2_original_'+name+'(');source+=`\nexport function ${name}(...args) { const start=performance.now(), stack=""; try { return __p2_original_${name}(...args); } finally { window.__p2?.push({name:${JSON.stringify(name)},start,ms:performance.now()-start,stack, count:args[0]?.count ?? null, buckets:args[1]?.buckets ?? null}); } }\n`;res.setHeader('Content-Type','text/javascript');return res.end(source)};const p=new URL(req.url,'http://localhost').pathname;if(process.env.NV_MIDI_4J_GENERIC_DROPDOWNS==='1'&&p==='/panels/panelTabContext.mjs'){const source=await fs.readFile(path.join(repo,'ApplicationSystem/public',p),'utf8');const old="}, { rebuildDropdowns: !/\\.(mid|midi)$/i.test(path) });";const changed=source.replace(old,'});');if(changed===source){res.statusCode=500;res.end('4J baseline transform failed');return}res.setHeader('Content-Type','text/javascript');res.end(changed);return}if(process.env.NV_MIDI_ACTIVATION_BASELINE==='1'&&baselineFiles.has(p)){try{const source=await fs.readFile(path.join(repo,'ApplicationSystem/public',p),'utf8');const transformed=baselineFiles.get(p)(source);if(transformed===source)throw Error('baseline transform failed '+p);res.setHeader('Content-Type','text/javascript');res.end(transformed)}catch(e){res.statusCode=500;res.end(String(e))}return}app(req,res)});await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
const profile=path.join(temp,'browser');
const browser=spawn('chromium',['--headless','--disable-gpu','--disable-dev-shm-usage','--js-flags=--expose-gc','--window-size=1200,900','--remote-debugging-port=0',`--user-data-dir=${profile}`,`http://127.0.0.1:${server.address().port}/`],{stdio:['ignore','ignore','pipe']});
try {
 const endpoint=await new Promise((resolve,reject)=>{let s='';const timer=setTimeout(()=>reject(Error('Chromium endpoint timeout')),20000);browser.stderr.on('data',d=>{s+=d;const m=s.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1])}});browser.on('exit',()=>reject(Error('Chromium exited')))});
 const ws=new WebSocket(endpoint);await new Promise((ok,fail)=>{ws.onopen=ok;ws.onerror=fail});let seq=0;const pending=new Map();let heapChunks=null;let traceResolve;const traceDone=new Promise(resolve=>traceResolve=resolve);ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='HeapProfiler.addHeapSnapshotChunk'&&heapChunks)heapChunks.push(m.params.chunk);if(m.method==='Tracing.tracingComplete')traceResolve(m.params.stream);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}};
 const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});
 const target=(await call('Target.getTargets')).targetInfos.find(t=>t.type==='page');const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
 await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
 for(let i=0;i<200;i++){const r=await call('Runtime.evaluate',{expression:"location.origin !== 'null' && document.readyState === 'complete'",returnByValue:true},sessionId);if(r.result?.value)break;await new Promise(r=>setTimeout(r,50));}
 const evaluate=async(expression,awaitPromise=false)=>{const r=await call('Runtime.evaluate',{expression,awaitPromise,returnByValue:true},sessionId);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 await evaluate('window.__p5Fixture = ' + JSON.stringify({wav:process.env.NV_P5_WAV || 'p2-100000.wav',midi:process.env.NV_P5_MIDI || 'midi-100.mid',plain:process.env.NV_P5_PLAIN === '1'}));
 if(process.env.NV_P5_TRACE) await call('Tracing.start',{categories:'devtools.timeline,blink.user_timing',transferMode:'ReturnAsStream'});
 const expression=await fs.readFile(new URL('./p5-toolbar-case.mjs',import.meta.url),'utf8');
 const result=await evaluate(expression,true);console.log('NV_P5_TOOLBAR '+JSON.stringify(result));if(process.env.NV_P5_TRACE){await call('Tracing.end');const stream=await traceDone,parts=[];while(true){const part=await call('IO.read',{handle:stream});parts.push(part.base64Encoded?Buffer.from(part.data,'base64'):Buffer.from(part.data));if(part.eof)break}await call('IO.close',{handle:stream});await fs.writeFile(process.env.NV_P5_TRACE,gzipSync(Buffer.concat(parts)))}ws.close();
} finally {browser.kill();await new Promise(resolve=>server.close(resolve));await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100})}

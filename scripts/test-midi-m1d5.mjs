// Nodevision/scripts/test-midi-m1d5.mjs
// This script runs bounded authenticated HTML MIDI score checks in a disposable runtime with Chromium sandboxing enabled.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const temp=await fs.mkdtemp('/tmp/nv-midi-app-');
process.env.NODEVISION_ROOT=temp;
const notes=(count)=>{const e=[];for(let i=0;i<count;i++)e.push(i?24:0,144,60+i%12,75,24,128,60+i%12,25);e.push(0x8f,0,255,47,0);return e};
const track=e=>[77,84,114,107,e.length>>>24,(e.length>>>16)&255,(e.length>>>8)&255,e.length&255,...e];
const fixture=count=>Buffer.from([77,84,104,100,0,0,0,6,0,1,0,2,1,224,...track(notes(count)),...track([0,255,3,5,104,101,108,108,111,0,176,7,100,0,255,47,0])]);
await fs.mkdir(path.join(temp,'Notebook','Copies Nested'),{recursive:true});
await fs.mkdir(path.join(temp,'Notebook','media'),{recursive:true});
await fs.writeFile(path.join(temp,'Notebook','media','pixel.png'),Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j5xkAAAAASUVORK5CYII=','base64'));
const {createCarolFixture}=await import('../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCarolFixture.mjs');
const {parseMidiDocument,serializeMidiDocument}=await import('../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs');
const {createMidiHistory}=await import('../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiHistory.mjs');
const {lyricsForTrack}=await import('../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiLyrics.mjs');
const verseDoc=parseMidiDocument(createCarolFixture()), verseTrack=verseDoc.tracks[0], verseHistory=createMidiHistory(verseDoc);
verseHistory.setVerses(verseTrack,[{id:'1',name:'Verse 1',visible:true},{id:'two',name:'Verse 2',visible:true},{id:'three',name:'Verse 3',visible:true}]);
verseHistory.setLyric(verseTrack,null,0,'Second',null,'two');verseHistory.setLyric(verseTrack,null,0,'Third',null,'three');
await fs.writeFile(path.join(temp,'Notebook','m1c.mid'),Buffer.from(serializeMidiDocument(verseDoc)));
const {createCelloStudyFixture,createThreeTrackFixture}=await import('../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMultiFixture.mjs');
await fs.writeFile(path.join(temp,'Notebook','long.mid'),Buffer.from(createCelloStudyFixture()));
const arrangementDoc=parseMidiDocument(createThreeTrackFixture()), arrangementHistory=createMidiHistory(arrangementDoc);
arrangementHistory.setVerses(arrangementDoc.tracks[2],[{id:'1',name:'Verse 1',visible:true},{id:'v2',name:'Verse 2',visible:true},{id:'v3',name:'Verse 3',visible:true}]);
arrangementHistory.setLyric(arrangementDoc.tracks[2],null,0,'Morning',null,'1');arrangementHistory.setLyric(arrangementDoc.tracks[2],null,0,'Sunrise',null,'v2');arrangementHistory.setLyric(arrangementDoc.tracks[2],null,0,'Stillness',null,'v3');
arrangementHistory.setMelisma(arrangementDoc.tracks[2],lyricsForTrack(arrangementDoc.tracks[2]).find(item=>item.text==='Morning').event,384);
const arrangementBytes=Buffer.from(serializeMidiDocument(arrangementDoc));
await fs.writeFile(path.join(temp,'Notebook','multi.mid'),arrangementBytes);
const oldText='// Disposable older runtime fixture\n', oldHash=createHash('sha256').update(oldText).digest('hex');
await fs.mkdir(path.join(temp,'Notebook','NodevisionDependencies'),{recursive:true});
await fs.writeFile(path.join(temp,'Notebook','NodevisionDependencies',`score-${oldHash}.mjs`),oldText);
await fs.writeFile(path.join(temp,'Notebook','older.html'),`<!doctype html><html><head><title>Older score</title></head><body><p>Original content</p><div data-nv-midi-score="multi.mid"></div><script>/* nodevision-published-midi */ import("./NodevisionDependencies/score-${oldHash}.mjs");</script></body></html>`);
await fs.writeFile(path.join(temp,'Notebook','carols.html'), '<!doctype html><html><head><title>Carols</title></head><body><h1>Christmas carol studies</h1><p>Before music</p><img src="media/pixel.png" alt="Fixture image"><p>Original test melodies and historical commentary placeholder.</p><p>After music</p><h2>References</h2><p>Original disposable test material.</p></body></html>');
const {default:createApp}=await import('../ApplicationSystem/server.mjs');
const app=await createApp({runtimeRoot:temp,applicationSystemRoot:path.join(repo,'ApplicationSystem'),nodeModulesDir:path.join(repo,'ApplicationSystem/node_modules'),host:'127.0.0.1',port:0});
const server=http.createServer(app); console.log('M1C: application created');await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
const profile=path.join(temp,'browser');
const browser=spawn('chromium',['--headless','--disable-gpu','--disable-dev-shm-usage','--window-size=1200,900','--remote-debugging-port=0',`--user-data-dir=${profile}`,`http://127.0.0.1:${server.address().port}/`],{stdio:['ignore','ignore','pipe']});
try {
 const endpoint=await new Promise((resolve,reject)=>{let s='';const timer=setTimeout(()=>reject(Error('Chromium endpoint timeout')),20000);browser.stderr.on('data',d=>{s+=d;const m=s.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1])}});browser.on('exit',()=>reject(Error('Chromium exited')))});
 console.log('M1C: Chromium endpoint ready'); const ws=new WebSocket(endpoint);await new Promise((ok,fail)=>{const timer=setTimeout(()=>{try{ws.close();}catch{} fail(Error('Chromium DevTools WebSocket timeout'));},10000);ws.onopen=()=>{clearTimeout(timer);ok();};ws.onerror=e=>{clearTimeout(timer);fail(e);};});let seq=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}};
 const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});
 console.log('M1C: DevTools connected'); const target=(await call('Target.getTargets')).targetInfos.find(t=>t.type==='page');const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
 console.log('M1C: page navigation'); await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
 for(let i=0;i<200;i++){const r=await call('Runtime.evaluate',{expression:"location.origin !== 'null' && document.readyState === 'complete'",returnByValue:true},sessionId);if(r.result?.value)break;await new Promise(r=>setTimeout(r,50));}
 console.log('M1C: page ready'); const expr=await fs.readFile(new URL('./midi-m1d5-browser.mjs',import.meta.url),'utf8');
 let timer;
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('MIDI workspace assertions timed out')),30000);});
 try {
  const res=await Promise.race([call('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true},sessionId),deadline]);
  if(res.exceptionDetails){const shot=await call('Page.captureScreenshot',{},sessionId);await fs.writeFile('/tmp/nodevision-m1d1-failure.png',Buffer.from(shot.data,'base64'));throw Error(res.exceptionDetails.exception?.description||res.exceptionDetails.text);}
  const shot=await call('Page.captureScreenshot',{},sessionId);await fs.writeFile('/tmp/nodevision-m1d2-editor.png',Buffer.from(shot.data,'base64'));
  console.log('NV_MIDI_RESULT '+JSON.stringify(res.result.value));
  const relocated=path.join(temp,'relocated');await fs.cp(path.join(temp,'Notebook'),relocated,{recursive:true});
  const staticServer=http.createServer(async(req,res)=>{try {const pathname=new URL(req.url,'http://localhost').pathname;const file=path.resolve(relocated,'.'+decodeURIComponent(pathname));if(!file.startsWith(relocated+path.sep))throw Error('invalid path');const data=await fs.readFile(file);res.setHeader('Content-Type',file.endsWith('.mjs')?'text/javascript':file.endsWith('.html')?'text/html':'application/octet-stream');res.end(data);}catch{res.writeHead(404);res.end('missing');}});
  await new Promise(resolve=>staticServer.listen(0,'127.0.0.1',resolve));
  try {
   const localOrigin=`http://127.0.0.1:${staticServer.address().port}`;
   await call('Page.navigate',{url:`${localOrigin}/carols.html`},sessionId);
   await new Promise(resolve=>setTimeout(resolve,800));
   const standalone=await call('Runtime.evaluate',{expression:`(async()=>{const pause=ms=>new Promise(r=>setTimeout(r,ms));let widgets;for(let i=0;i<200;i++){widgets=[...document.querySelectorAll('[data-nv-midi-score]')];if(widgets.length===3&&widgets.every(w=>w.shadowRoot?.querySelector('svg')))break;await pause(50);}return {count:widgets?.length,ready:widgets?.map(w=>!!w.shadowRoot?.querySelector('svg')),text:widgets?.map(w=>w.shadowRoot?.textContent.slice(-350)),sources:widgets?.map(w=>w.dataset.nvMidiScore),status:widgets?.map(w=>w.shadowRoot?.querySelector('[role=status]')?.textContent), lyricX:widgets?.[0]?.shadowRoot?.querySelector('svg text:last-child')?.getAttribute('x')};})()`,awaitPromise:true,returnByValue:true},sessionId);
   const data=standalone.result.value;console.log('NV_STANDALONE_RESULT '+JSON.stringify(data));if(data?.count!==3||!data.ready.every(Boolean)||!data.sources.every(source=>source==='multi.mid')||data.status.some(Boolean))throw Error('Standalone score initialization failed');
   if(data.text[0].includes('Violin') || data.text[0].includes('Viola') || !data.text[0].includes('Cello') || !data.text[1].includes('Sunrise') || data.text[2].includes('Morning') || !data.text[2].includes('Violin')) throw Error('Standalone per-widget configurations were not applied');
   if(data.text[0].includes('Sunrise') || !data.text[1].includes('Stillness')) throw Error('Standalone verse selections were not isolated');
   const expectedMidiHash=createHash('sha256').update(arrangementBytes).digest('hex'), observedMidiHash=createHash('sha256').update(await fs.readFile(path.join(temp,'Notebook','multi.mid'))).digest('hex');
   if(observedMidiHash!==expectedMidiHash) throw Error('Source MIDI was modified');
   console.log('NV_MIDI_SOURCE_SHA256 '+observedMidiHash);
   if((await fs.readFile(path.join(temp,'Notebook','NodevisionDependencies',`score-${oldHash}.mjs`),'utf8'))!==oldText) throw Error('Older runtime changed');
   const widths=await call('Runtime.evaluate',{expression:`(async()=>{const w=document.querySelector('[data-nv-midi-score]'),out=[];for(const width of [400,600,800,1000]){w.style.maxWidth='none';w.style.width=width+'px';await new Promise(r=>setTimeout(r,300));out.push({width:w.clientWidth,systems:w.shadowRoot.querySelectorAll('.nv-published-score-system').length});}return out;})()`,awaitPromise:true,returnByValue:true},sessionId);
   console.log('NV_WIDTHS '+JSON.stringify(widths.result.value));if(widths.result.value[0].systems<widths.result.value.at(-1).systems)throw Error('Unexpected score reflow');
   const localCheck=await call('Runtime.evaluate',{expression:`performance.getEntriesByType('resource').map(e=>e.name).filter(name=>new URL(name).origin!==location.origin)`,returnByValue:true},sessionId);
   if(localCheck.result.value.length)throw Error('Standalone requested external resources: '+localCheck.result.value.join(', '));
   console.log('NV_LOCAL_RESOURCES_ONLY');
   await call('Runtime.evaluate',{expression:`(()=>{const Base=window.AudioContext;window.AudioContext=class extends Base {constructor(){super();const ctx=this,oscillator=ctx.createOscillator.bind(ctx);ctx.createOscillator=()=>{const node=oscillator(),start=node.start.bind(node);node.start=(...args)=>{(window.__scoreVoices ||= []).push({frequency:node.frequency.value,type:node.type});return start(...args);};return node;};const create=ctx.createGain.bind(ctx);ctx.createGain=()=>{const gain=create(),connect=gain.connect.bind(gain);gain.connect=(destination,...args)=>{if(destination===ctx.destination){window.__scoreAnalyser=ctx.createAnalyser();connect(window.__scoreAnalyser);return window.__scoreAnalyser.connect(destination);}return connect(destination,...args);};return gain;};}};})()`},sessionId);
   const coordinates=await call('Runtime.evaluate',{expression:`(()=>{const b=document.querySelector('[data-nv-midi-score]').shadowRoot.querySelector('button');b.scrollIntoView();const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`,returnByValue:true},sessionId);
   const point=coordinates.result.value;await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point},sessionId);await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point},sessionId);
   const audio=await call('Runtime.evaluate',{expression:`(async()=>{let peak=0;for(let i=0;i<50;i++){await new Promise(r=>setTimeout(r,50));const a=window.__scoreAnalyser;if(a){const data=new Float32Array(a.fftSize);a.getFloatTimeDomainData(data);for(const v of data)peak=Math.max(peak,Math.abs(v));}}return peak;})()`,awaitPromise:true,returnByValue:true},sessionId);
   console.log('NV_STANDALONE_AUDIO_PEAK '+audio.result.value);if(!(audio.result.value>0.00001))throw Error('No non-silent Web Audio signal measured');
   const firstVoices=await call('Runtime.evaluate',{expression:`window.__scoreVoices || []`,returnByValue:true},sessionId);
   const close=(frequency,target)=>Math.abs(frequency-target)<1, firstFundamentals=firstVoices.result.value.filter((voice,index)=>index%3===0);
   if(!firstFundamentals.some(v=>close(v.frequency,130.81)) || firstFundamentals.some(v=>close(v.frequency,659.26)||close(v.frequency,261.63))) throw Error('Cello-only playback scheduled unexpected pitches');
   await call('Runtime.evaluate',{expression:'window.__scoreVoices=[]'},sessionId);
   const cPoint=(await call('Runtime.evaluate',{expression:`(()=>{const b=document.querySelectorAll('[data-nv-midi-score]')[2].shadowRoot.querySelector('button');b.scrollIntoView();const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`,returnByValue:true},sessionId)).result.value;
   await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...cPoint},sessionId);await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...cPoint},sessionId);
   await new Promise(resolve=>setTimeout(resolve,500));
   const arrangementVoices=(await call('Runtime.evaluate',{expression:'window.__scoreVoices || []',returnByValue:true},sessionId)).result.value;
   const arrangementFundamentals=arrangementVoices.filter((voice,index)=>index%3===0);
   if(!arrangementFundamentals.some(v=>close(v.frequency,659.26)&&v.type==='sawtooth') || !arrangementFundamentals.some(v=>close(v.frequency,130.81)) || arrangementFundamentals.some(v=>close(v.frequency,261.63))) throw Error('Configured playback did not schedule the expected pitches and override');
   console.log('NV_CONFIGURED_VOICES '+JSON.stringify({cello:firstVoices.result.value,arrangement:arrangementVoices}));

   await call('Page.navigate',{url:`${localOrigin}/Copies%20Nested/score%20copy.html`},sessionId);
   const copied=await call('Runtime.evaluate',{expression:`(async()=>{for(let i=0;i<200;i++){const w=[...document.querySelectorAll('[data-nv-midi-score]')];if(w.length===3&&w.every(x=>x.shadowRoot?.querySelector('svg')))return w.map(x=>({source:x.dataset.nvMidiScore,status:x.shadowRoot.querySelector('[role=status]').textContent}));await new Promise(r=>setTimeout(r,50));}return [];})()`,awaitPromise:true,returnByValue:true},sessionId);
   if(copied.result.value.length!==3||copied.result.value.some(item=>item.source!=='../multi.mid'||item.status))throw Error('Relocated Save As copy did not render');
   console.log('NV_SAVE_COPY_RELOCATED '+JSON.stringify(copied.result.value));
   const print=await call('Emulation.setEmulatedMedia',{media:'print'},sessionId);
   const hidden=await call('Runtime.evaluate',{expression:`[...document.querySelectorAll('[data-nv-midi-score]')].every(w=>[...w.shadowRoot.querySelectorAll('button')].every(b=>getComputedStyle(b).display==='none'))`,returnByValue:true},sessionId);if(!hidden.result.value)throw Error('Print controls visible');
   await call('Emulation.setEmulatedMedia',{media:''},sessionId);
   const shot=await call('Page.captureScreenshot',{},sessionId);await fs.writeFile('/tmp/nodevision-m1d2-standalone.png',Buffer.from(shot.data,'base64'));
   const pdf=await call('Page.printToPDF',{printBackground:true},sessionId);await fs.writeFile('/tmp/nodevision-m1d2-print.pdf',Buffer.from(pdf.data,'base64'));
   const a4=await call('Page.printToPDF',{printBackground:true,paperWidth:8.2677165,paperHeight:11.6929134},sessionId);await fs.writeFile('/tmp/nodevision-m1e3-a4.pdf',Buffer.from(a4.data,'base64')); 
  } finally {staticServer.closeAllConnections();await new Promise(resolve=>staticServer.close(resolve));}
  ws.close();
 } catch(error) {
  const status=await Promise.race([call('Runtime.evaluate',{expression:"document.body.dataset.m1b5Stage",returnByValue:true},sessionId),new Promise(resolve=>setTimeout(()=>resolve(null),2000))]);
  console.error('MIDI workspace stage:',status?.result?.value ?? 'unresponsive'); throw error;
 } finally {clearTimeout(timer);}

} finally {browser.kill();server.closeAllConnections();await Promise.race([new Promise(resolve=>server.close(resolve)),new Promise(resolve=>setTimeout(resolve,2000))]);await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100})}

// Run against a disposable Nodevision runtime, with its actual toolbar, editor host and save API.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const temp=await fs.mkdtemp('/tmp/nv-midi-app-');
process.env.NODEVISION_ROOT=temp;
const notes=(count)=>{const e=[];for(let i=0;i<count;i++)e.push(i?24:0,144,60+i%12,75,24,128,60+i%12,25);e.push(0x8f,0,255,47,0);return e};
const track=e=>[77,84,114,107,e.length>>>24,(e.length>>>16)&255,(e.length>>>8)&255,e.length&255,...e];
const fixture=count=>Buffer.from([77,84,104,100,0,0,0,6,0,1,0,2,1,224,...track(notes(count)),...track([0,255,3,5,104,101,108,108,111,0,176,7,100,0,255,47,0])]);
await fs.mkdir(path.join(temp,'Notebook'),{recursive:true});
for(const n of [100,1000,10000,50000])await fs.writeFile(path.join(temp,'Notebook',`midi-${n}.mid`),fixture(n));
await fs.writeFile(path.join(temp,'Notebook','cursor-empty.mid'),Buffer.from([77,84,104,100,0,0,0,6,0,0,0,1,0,96,77,84,114,107,0,0,0,4,0,255,47,0]));
await fs.writeFile(path.join(temp,'Notebook','cursor-multi.mid'),Buffer.from([77,84,104,100,0,0,0,6,0,1,0,2,0,96,...track([0,144,60,90,96,128,60,0,0,144,62,90,96,128,62,0,0,255,47,0]),...track([0,145,72,90,96,129,72,0,0,145,74,90,96,129,74,0,0,255,47,0])]));
if(process.env.NODEVISION_MIDI_BROWSER_TEST==='./midi-lyric-sync-browser.mjs'){
 const dir='../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/';
 const {parseMidiDocument,serializeMidiDocument}=await import(dir+'MidiDocument.mjs'),{createMidiHistory}=await import(dir+'MidiHistory.mjs'),{prepareRestChange}=await import(dir+'MidiRests.mjs'),{prepareSequentialInsert}=await import(dir+'MidiSequentialInsert.mjs'),{lyricsForTrack}=await import(dir+'MidiLyrics.mjs');
 const doc=parseMidiDocument(await fs.readFile(path.join(temp,'Notebook','cursor-multi.mid'))),first=doc.tracks[0],history=createMidiHistory(doc),second=doc.notes.find(n=>n.track===first&&n.on.tick===96);
 second.on.tick=192;second.off.tick=288;first.endEvent.tick=288;first.modified=doc.modified=true;
 history.trackChange(prepareRestChange(doc,[{track:first,tick:96,duration:'q'},{track:first,tick:288,duration:'h'}]));
 history.trackChange(prepareSequentialInsert(doc,first,{tick:480,duration:96,pitch:64}));
 history.setVerses(first,[{id:'1',name:'Verse 1',visible:true},{id:'hidden',name:'Hidden verse',visible:false}]);
 history.setLyric(first,null,192,'middle');history.setLyric(first,null,480,'last');history.setLyric(first,null,480,'hidden',null,'hidden');
 history.setMelisma(first,lyricsForTrack(first).find(l=>l.text==='middle').event,576);history.setLyric(doc.tracks[1],null,0,'other track');
 first.events.push({id:doc.nextId++,tick:0,order:first.nextOrder++,data:[255,89,2,1,0]});
 await fs.writeFile(path.join(temp,'Notebook','cursor-sync.mid'),Buffer.from(serializeMidiDocument(doc)));
 await fs.writeFile(path.join(temp,'Notebook','sync-score.html'),'<!doctype html><html><head><title>MIDI sync regression</title></head><body><p>Published score</p></body></html>');
}
for(const [name,division] of [['cursor-odd.mid',97],['cursor-smpte.mid',0xe728]]){const bytes=await fs.readFile(path.join(temp,'Notebook','cursor-empty.mid'));bytes.writeUInt16BE(division,12);await fs.writeFile(path.join(temp,'Notebook',name),bytes);}
const {default:createApp}=await import('../ApplicationSystem/server.mjs');
const app=await createApp({runtimeRoot:temp,applicationSystemRoot:path.join(repo,'ApplicationSystem'),nodeModulesDir:path.join(repo,'ApplicationSystem/node_modules'),host:'127.0.0.1',port:0});
const server=http.createServer(app);await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
const profile=path.join(temp,'browser');
const browser=spawn('chromium',['--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--window-size=1200,900','--remote-debugging-port=0',`--user-data-dir=${profile}`,`http://127.0.0.1:${server.address().port}/`],{stdio:['ignore','ignore','pipe']});
try {
 const endpoint=await new Promise((resolve,reject)=>{let s='';const timer=setTimeout(()=>reject(Error('Chromium endpoint timeout')),20000);browser.stderr.on('data',d=>{s+=d;const m=s.match(/DevTools listening on (ws:\/\/[^\s]+)/);if(m){clearTimeout(timer);resolve(m[1])}});browser.on('exit',()=>reject(Error('Chromium exited')))});
 const ws=new WebSocket(endpoint);await new Promise((ok,fail)=>{ws.onopen=ok;ws.onerror=fail});let seq=0;const pending=new Map();ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}};
 const call=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});
 const target=(await call('Target.getTargets')).targetInfos.find(t=>t.type==='page');const {sessionId}=await call('Target.attachToTarget',{targetId:target.targetId,flatten:true});
 await call('Page.navigate',{url:`http://127.0.0.1:${server.address().port}/`},sessionId);
 for(let i=0;i<200;i++){const r=await call('Runtime.evaluate',{expression:"location.origin !== 'null' && document.readyState === 'complete'",returnByValue:true},sessionId);if(r.result?.value)break;await new Promise(r=>setTimeout(r,50));}
 const expr=await fs.readFile(new URL(process.env.NODEVISION_MIDI_BROWSER_TEST || './midi-cursor-browser.mjs',import.meta.url),'utf8');
 const res=await call('Runtime.evaluate',{expression:expr,awaitPromise:true,returnByValue:true},sessionId);if(res.exceptionDetails)throw Error(res.exceptionDetails.exception?.description||res.exceptionDetails.text);console.log('NV_MIDI_RESULT '+JSON.stringify(res.result.value));
 if(process.env.NODEVISION_MIDI_BROWSER_TEST==='./midi-keyboard-geometry-browser.mjs'){
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  await call('Emulation.setDeviceMetricsOverride',{width:1200,height:1100,deviceScaleFactor:1,mobile:false},sessionId);await new Promise(r=>setTimeout(r,300));
  const dir=process.env.NODEVISION_MIDI_GEOMETRY_DIR || '/tmp/nv-midi-keyboard-sizing',phase=process.env.NODEVISION_MIDI_GEOMETRY_PHASE || 'after';await fs.mkdir(dir,{recursive:true});
  const read=()=>evaluate('window.__nvGeometry.snapshot()');
  const shot=async(name,snapshot)=>{const r=snapshot.cell.rect;const image=await call('Page.captureScreenshot',{format:'png',clip:{x:r.x,y:r.y,width:r.width,height:r.height,scale:1},captureBeyondViewport:true},sessionId);await fs.writeFile(path.join(dir,`${phase}-${name}.png`),Buffer.from(image.data,'base64'));};
  await evaluate("(()=>{const p=window.__nvGeometry.cell;p.querySelector('[data-midi-duration-method=custom]').click();const n=p.querySelector('[data-midi-custom-duration]');n.value='1.25';n.dispatchEvent(new Event('change',{bubbles:true}));})()");
  const initial=await read();
  const verify=(value,message)=>{if(!value)throw Error('MIDI keyboard geometry: '+message);};
  const checkNote=(s,label,checkScore=true)=>{const inner=s.region.rect.height-2,key=s.natural?.rect.height,black=s.accidental?.rect.height;
   verify(key>=inner*.98 && Math.abs(key-inner)<2,label+' natural key '+key+' / '+inner);
   verify(black/key>=.60 && black/key<=.65,label+' accidental proportion '+black/key);
   verify(Math.abs(s.octave.rect.height-key)<1,label+' octave height');
   verify(Math.abs(s.region.rect.y-s.toolbar.rect.bottom)<1 && Math.abs(s.natural.rect.bottom-(s.region.rect.bottom-1))<1,label+' keyboard fills available region');
   verify(Math.abs(s.region.rect.bottom-(s.surface.rect.bottom-4))<1,label+' bottom alignment');
   verify(s.natural.style.alignItems==='flex-end',label+' label alignment');
   verify((!checkScore || s.score===initial.score) && s.duration===initial.duration && s.method===initial.method && s.custom===initial.custom && s.base===initial.base,label+' composition state');};
  const results=[];for(const desired of [150,250,400,600]){
   const before=await read(),d=before.divider.rect,x=d.x+Math.min(35,d.width/4),y=d.y+d.height/2,dy=before.cell.rect.height-desired;
   await call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y},sessionId);await call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1},sessionId);
   const samples=[];for(let i=1;i<=8;i++){await call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y:y+dy*i/8,button:'left',buttons:1},sessionId);await new Promise(r=>setTimeout(r,35));const s=await read();samples.push({cell:s.cell.rect.height,region:s.region.rect.height,key:s.natural?.rect.height});}
   await call('Input.dispatchMouseEvent',{type:'mouseReleased',x,y:y+dy,button:'left',clickCount:1},sessionId);await new Promise(r=>setTimeout(r,250));let note=await read();
   for(let correction=0;correction<3 && Math.abs(note.cell.rect.height-desired)>1;correction++){
    const d=note.divider.rect,x=d.x+Math.min(35,d.width/4),y=d.y+d.height/2,dy=note.cell.rect.height-desired;
    await call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y},sessionId);await call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1},sessionId);await call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y:y+dy,button:'left',buttons:1},sessionId);await call('Input.dispatchMouseEvent',{type:'mouseReleased',x,y:y+dy,button:'left',clickCount:1},sessionId);await new Promise(r=>setTimeout(r,180));note=await read();
   }
   await shot(`note-${desired}`,note);
   if(phase==='after'){verify(Math.abs(note.cell.rect.height-desired)<16,'divider target '+desired);checkNote(note,'note '+desired);verify(samples.every(s=>Math.abs(s.key-(s.region-2))<3),'continuous resize '+desired);}
   await evaluate("window.__nvGeometry.cell.querySelector('[data-midi-composition-mode]').click()");await new Promise(r=>setTimeout(r,150));const rest=await read();await shot(`rest-${desired}`,rest);
   if(phase==='after'){verify(rest.mode==='rest' && Math.abs(rest.rest.rect.height-(rest.region.rect.height-2))<2,'rest geometry '+desired);verify(Math.abs(rest.region.rect.height-note.region.rect.height)<1 && rest.score===initial.score && rest.duration===initial.duration && rest.method===initial.method && rest.custom===initial.custom,'rest state '+desired);}
   await evaluate("window.__nvGeometry.cell.querySelector('[data-midi-composition-mode]').click()");await new Promise(r=>setTimeout(r,150));results.push({desired,note,rest,samples});
  }
  const resize=async desired=>{const s=await read(),d=s.divider.rect,x=d.x+Math.min(35,d.width/4),y=d.y+d.height/2,dy=s.cell.rect.height-desired;await call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y},sessionId);await call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1},sessionId);await call('Input.dispatchMouseEvent',{type:'mouseMoved',x,y:y+dy,button:'left',buttons:1},sessionId);await new Promise(r=>setTimeout(r,200));await call('Input.dispatchMouseEvent',{type:'mouseReleased',x,y:y+dy,button:'left',clickCount:1},sessionId);await new Promise(r=>setTimeout(r,200));};
  await resize(150);await evaluate("(()=>{const r=document.querySelector('#midi-editor-root');r.focus();r.dispatchEvent(new KeyboardEvent('keydown',{key:'a',code:'KeyA',bubbles:true,cancelable:true}));})()");await new Promise(r=>setTimeout(r,100));const heldBefore=await read();
  await resize(400);const heldAfter=await read();await shot('held-resize',heldAfter);
  if(phase==='after'){checkNote(heldAfter,'held note after resize',false);verify(heldAfter.score===heldBefore.score,'held resize leaves the score unchanged');verify(heldAfter.sounding==='true'&&heldAfter.naturalColor==='rgb(255, 215, 0)','held key remains sounding and gold');}
  await evaluate("document.querySelector('#midi-editor-root').dispatchEvent(new KeyboardEvent('keyup',{key:'a',code:'KeyA',bubbles:true,cancelable:true}))");await new Promise(r=>setTimeout(r,200));const released=await read();
  console.log('NV_MIDI_GEOMETRY '+JSON.stringify({phase,results,held:{before:heldBefore,after:heldAfter,released}}));
 }
 if(process.env.NODEVISION_MIDI_BROWSER_TEST==='./midi-duration-input-browser.mjs'){
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  const target=async selector=>evaluate(`(()=>{const el=window.__nvDurationBrowser.panel.querySelector(${JSON.stringify(selector)});if(!el)throw Error('Missing ${selector}');el.scrollIntoView({block:'center',inline:'center'});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height*.8}})()`);
  const mouse=async(type,p)=>call('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...p},sessionId);
  await evaluate(`(()=>{const b=window.__nvDurationBrowser.panel.querySelector('[data-midi-duration-method="timed"]');b.click()})()`);
  const p=await target('[data-midi="60"]'),beforeDurations=await evaluate('window.__nvDurationBrowser.doc().notes.map(n=>n.off.tick-n.on.tick)'),before=beforeDurations.length;
  await mouse('mousePressed',p);await new Promise(r=>setTimeout(r,240));
  const held=await evaluate(`(()=>{const e=window.__nvDurationBrowser.panel.querySelector('[data-midi="60"]');return {color:getComputedStyle(e).backgroundColor,sounding:e.dataset.midiSounding,count:window.__nvDurationBrowser.doc().notes.length}})()`);
  if(held.color!=='rgb(255, 215, 0)'||held.sounding!=='true'||held.count!==before)throw Error('Native held key feedback failed: '+JSON.stringify(held));
  if(process.env.NODEVISION_MIDI_SCREENSHOT){const shot=await call('Page.captureScreenshot',{format:'png'},sessionId);await fs.writeFile(process.env.NODEVISION_MIDI_SCREENSHOT,Buffer.from(shot.data,'base64'));}
  await mouse('mouseReleased',p);await new Promise(r=>setTimeout(r,100));
  const after=await evaluate('window.__nvDurationBrowser.doc().notes.map(n=>n.off.tick-n.on.tick)');if(after.length!==before+1||after.filter(value=>value===72).length!==beforeDurations.filter(value=>value===72).length+1)throw Error('Native timed mouse insertion failed: '+JSON.stringify(after));
  await evaluate(`window.__nvDurationBrowser.panel.querySelector('[data-midi-composition-mode]').click()`);await new Promise(r=>setTimeout(r,150));
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1},sessionId);
  const rest=await target('[data-midi-rest-button]'),restBefore=await evaluate('window.__nvDurationBrowser.doc().rests.filter(r=>!r.deleted).length');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[rest]},sessionId);await new Promise(r=>setTimeout(r,240));
  const restHeld=await evaluate(`getComputedStyle(window.__nvDurationBrowser.panel.querySelector('[data-midi-rest-button]')).backgroundColor`);if(restHeld!=='rgb(255, 215, 0)')throw Error('Native held rest was not gold');
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sessionId);await new Promise(r=>setTimeout(r,100));
  const restAfter=await evaluate('window.__nvDurationBrowser.doc().rests.filter(r=>!r.deleted).length');if(restAfter!==restBefore+1)throw Error('Native timed touch rest failed');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[rest]},sessionId);await call('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]},sessionId);await new Promise(r=>setTimeout(r,100));
  if(await evaluate('window.__nvDurationBrowser.doc().rests.filter(r=>!r.deleted).length')!==restAfter)throw Error('Canceled touch inserted a rest');
  await evaluate(`(()=>{const f=window.__nvDurationBrowser;f.panel.querySelector('[data-midi-composition-mode]').click();f.panel.querySelector('[data-midi-duration="q"]').click();f.root.focus()})()`);await new Promise(r=>setTimeout(r,150));
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'a',code:'KeyA',windowsVirtualKeyCode:65},sessionId);
  if(await evaluate(`window.__nvDurationBrowser.panel.querySelector('[data-midi="60"]')?.dataset.midiSounding`)!=='true')throw Error('Native computer-keyboard note did not show held state');
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'a',code:'KeyA',windowsVirtualKeyCode:65},sessionId);
  if(await evaluate(`window.__nvDurationBrowser.panel.querySelector('[data-midi="60"]')?.dataset.midiSounding`)==='true')throw Error('Native computer-keyboard release did not clear held state');
  console.log('NV_MIDI_DURATION_NATIVE {"mouseTimedNote":true,"touchTimedRest":true,"heldGold":true,"touchCancel":true,"computerKeyboard":true}');
 }
 if(process.env.NODEVISION_MIDI_BROWSER_TEST==='./midi-range-clipboard-browser.mjs'){
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  await call('Browser.grantPermissions',{origin:`http://127.0.0.1:${server.address().port}`,permissions:['clipboardReadWrite','clipboardSanitizedWrite']});
  const click=async point=>{await call('Input.dispatchMouseEvent',{type:'mouseMoved',...point},sessionId);await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point},sessionId);await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point},sessionId);};
  const shortcut=async(key,code,n)=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:n,modifiers:2},sessionId);await call('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:n,modifiers:2},sessionId);};
  const point=await evaluate(`(()=>{const el=window.__nvRangeClipboard.host.querySelector('[data-midi-score-pitch="60"]');el.scrollIntoView({block:'center',inline:'center'});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await click(point);await shortcut('c','KeyC',67);
  const copied=await evaluate('navigator.clipboard.readText()');if(!copied.startsWith('Nodevision MIDI range v1\n'))throw Error('Native Ctrl+C did not copy the selected range: '+copied.slice(0,100));
  const measure=async number=>evaluate(`(async()=>{const f=window.__nvRangeClipboard,area=f.root.querySelector('#midi-editing-area'),find=()=>[...f.host.querySelectorAll('text')].find(x=>x.textContent===${JSON.stringify(String(number))});let el=find();if(!el){area.scrollTop=${number===1?'0':'area.scrollHeight'};await new Promise(r=>setTimeout(r,100));el=find();}if(!el)throw Error('Measure ${number} label missing');el.scrollIntoView({block:'center',inline:'center'});const r=el.getBoundingClientRect(),svg=el.closest('svg').getBoundingClientRect();return {x:r.left+20,y:svg.top+90}})()`);
  const dest=await measure(2);
  await click(dest);await shortcut('v','KeyV',86);
  const result=await evaluate(`(()=>({ticks:window.__nvRangeClipboard.doc().notes.map(n=>n.on.tick),status:window.__nvRangeClipboard.root.querySelector('#midi-status').textContent}))()`);
  if(result.ticks.join()!=='0,96,192,288,384,480,576,672,768')throw Error('Native paste did not use selected measure: '+JSON.stringify(result));
  await click(await measure(4));await shortcut('v','KeyV',86);
  const appended=await evaluate('window.__nvRangeClipboard.doc().notes.map(n=>n.on.tick)');
  if(appended.join()!=='0,96,192,288,384,480,576,672,768,1152,1248,1344,1440')throw Error('Paste into trailing empty measure failed: '+JSON.stringify(appended));
  await shortcut('z','KeyZ',90);let ticks=await evaluate('window.__nvRangeClipboard.doc().notes.map(n=>n.on.tick)');
  if(ticks.join()!==result.ticks.join())throw Error('Undo did not remove the appended measure: '+JSON.stringify(ticks));
  await shortcut('y','KeyY',89);ticks=await evaluate('window.__nvRangeClipboard.doc().notes.map(n=>n.on.tick)');
  if(ticks.join()!==appended.join())throw Error('Redo did not restore the appended measure: '+JSON.stringify(ticks));
  const occupied=await measure(1);await click(occupied);await shortcut('v','KeyV',86);
  const collision=await evaluate(`(()=>({ticks:window.__nvRangeClipboard.doc().notes.map(n=>n.on.tick),status:window.__nvRangeClipboard.root.querySelector('#midi-status').textContent}))()`);
  if(collision.ticks.join()!==appended.join()||!collision.status.includes('contains musical events'))throw Error('Occupied destination was not rejected: '+JSON.stringify(collision));
  const saved=await evaluate(`(async()=>{await window.saveMIDIFile('cursor-empty.mid',{notify:false});const bytes=await fetch('/Notebook/cursor-empty.mid?range-clipboard').then(r=>r.arrayBuffer());const {parseMidiDocument}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs');return parseMidiDocument(bytes).notes.map(n=>n.on.tick)})()`);
  if(saved.join()!==appended.join())throw Error('Saved MIDI did not retain pasted measures: '+JSON.stringify(saved));
  console.log('NV_MIDI_RANGE_CLIPBOARD_NATIVE {"copy":true,"selectedMeasurePaste":true,"append":true,"undoRedo":true,"collisionRejected":true,"saveReopen":true}');
 }
 if(process.env.NODEVISION_MIDI_BROWSER_TEST==='./midi-lyrics-tool-browser.mjs'){
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  const point=await evaluate(`(()=>{const f=window.__nvLyricsBrowser,el=f.host.querySelector('[data-midi-lyric-tick="0"] text');el.scrollIntoView({block:'center',inline:'center'});const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return {x,y,before:f.lyrics()[0].text,hit:document.elementFromPoint(x,y)?.outerHTML.slice(0,250),rect:r.toJSON()}})()`);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x,y:point.y},sessionId);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:point.x,y:point.y},sessionId);
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:point.x,y:point.y},sessionId);
  const caret=await evaluate(`(()=>{const i=window.__nvLyricsBrowser.host.querySelector('[data-midi-lyric-editor]');return i&&{focused:document.activeElement===i,start:i.selectionStart,end:i.selectionEnd}})()`);
  if(!caret?.focused||caret.start!==caret.end||caret.start<=0||caret.start>=point.before.length)throw Error('Native click did not place a caret inside the lyric: '+JSON.stringify({caret,point}));
  await call('Input.insertText',{text:'Q'},sessionId);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39,modifiers:8},sessionId);
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowRight',code:'ArrowRight',windowsVirtualKeyCode:39,modifiers:8},sessionId);
  const selection=await evaluate(`(()=>{const i=window.__nvLyricsBrowser.host.querySelector('[data-midi-lyric-editor]');return {start:i.selectionStart,end:i.selectionEnd}})()`);
  if(selection.start!==caret.start+1||selection.end!==caret.start+2)throw Error('Native keyboard selection failed: '+JSON.stringify(selection));
  await call('Input.insertText',{text:'Z'},sessionId);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13},sessionId);
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13},sessionId);
  const after=await evaluate('window.__nvLyricsBrowser.lyrics()[0].text');
  if(after!==point.before.slice(0,caret.start)+'QZ'+point.before.slice(caret.start+1))throw Error('Native typing did not insert and replace at the lyric caret: '+after);
  console.log('NV_MIDI_LYRICS_NATIVE {"mouseCaret":true,"textInsertion":true,"textSelection":true}');
 }
 if(process.env.NODEVISION_MIDI_BROWSER_TEST==='./midi-composition-controls-browser.mjs'){
  if(process.env.NODEVISION_MIDI_SCREENSHOT){const shot=await call('Page.captureScreenshot',{format:'png'},sessionId);await fs.writeFile(process.env.NODEVISION_MIDI_SCREENSHOT,Buffer.from(shot.data,'base64'));}
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  const target=async selector=>evaluate(`(()=>{const el=window.__nvCompositionBrowser.panel.querySelector(${JSON.stringify(selector)});el.scrollIntoView({block:'center',inline:'center'});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,width:r.width,height:r.height}})()`);
  const mouse=async p=>{await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x,y:p.y},sessionId);await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:p.x,y:p.y},sessionId);await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:p.x,y:p.y},sessionId);};
  const touch=async p=>{await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y}]},sessionId);await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]},sessionId);};
  await mouse(await target('[data-midi-composition-mode]'));await evaluate('new Promise(r=>setTimeout(r,100))');
  if(await evaluate('window.NodevisionMIDITools.getCompositionMode()')!=='rest')throw Error('Native mouse did not switch to rest mode');
  if(process.env.NODEVISION_MIDI_REST_SCREENSHOT){const shot=await call('Page.captureScreenshot',{format:'png'},sessionId);await fs.writeFile(process.env.NODEVISION_MIDI_REST_SCREENSHOT,Buffer.from(shot.data,'base64'));}
  await evaluate(`(()=>{const f=window.__nvCompositionBrowser;f.previewCount=0;f.originalPreview=window.NodevisionMIDITools.preview;window.NodevisionMIDITools.preview=(...args)=>{f.previewCount++;return f.originalPreview(...args)}})()`);
  await call('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1},sessionId);
  const beforeDisabled=await evaluate('window.__nvCompositionBrowser.notes().length'),beforeRest=await evaluate('window.__nvCompositionBrowser.rests().length');await touch(await target('[data-midi-rest-button]'));await evaluate('new Promise(r=>setTimeout(r,100))');
  if(await evaluate('window.__nvCompositionBrowser.notes().length')!==beforeDisabled||await evaluate('window.__nvCompositionBrowser.previewCount')!==0||await evaluate('window.__nvCompositionBrowser.rests().length')!==beforeRest+1)throw Error('Rest button did not insert a silent rest');
  const point=await evaluate(`(()=>{const f=window.__nvCompositionBrowser;f.root.focus();f.root.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true}));const cursor=f.host.querySelector('[data-midi-cursor]');if(!cursor)throw Error('missing caret');cursor.scrollIntoView({block:'center',inline:'center'});const r=cursor.getBoundingClientRect();return {x:r.left+26,y:r.top+r.height/2,before:f.rests().length}})()`);
  await mouse(point);if(await evaluate('window.__nvCompositionBrowser.rests().length')!==point.before+1)throw Error('Native staff click did not insert a rest: '+JSON.stringify({point,detail:await evaluate(`(()=>{const f=window.__nvCompositionBrowser;return {status:f.root.querySelector('#midi-status')?.textContent,selection:window.NodevisionState.midiSelectionCount,hit:document.elementFromPoint(${point.x},${point.y})?.outerHTML.slice(0,160),cursor:f.host.querySelector('[data-midi-cursor]')?.dataset.tick}})()`)}));
  await touch(await target('[data-midi-composition-mode]'));await evaluate('new Promise(r=>setTimeout(r,200))');
  if(await evaluate('window.NodevisionMIDITools.getCompositionMode()')!=='note')throw Error('Native touch did not switch to note mode');
  await touch(await target('[data-midi-duration="q"]'));await evaluate('new Promise(r=>setTimeout(r,100))');
  if(await evaluate(`window.__nvCompositionBrowser.panel.querySelector('[data-midi-duration="q"]').getAttribute('aria-pressed')`)!=='true')throw Error('Native touch did not select duration');
  const count=await evaluate('window.__nvCompositionBrowser.notes().length');
  await touch(await target('[data-midi="60"]'));await evaluate('new Promise(r=>setTimeout(r,100))');
  if(await evaluate('window.__nvCompositionBrowser.notes().length')!==count+1)throw Error('Native touch did not insert a piano note');
  console.log('NV_MIDI_NATIVE_INPUT {"mouse":true,"touch":true,"staffRest":true,"touchNote":true}');
 }
 if(process.env.NODEVISION_MIDI_BROWSER_TEST==='./midi-keyboard-appearance-browser.mjs'){
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  await evaluate(`(()=>{const s=document.querySelector('#nv-midi-appearance-settings [data-scheme]');s.value='custom';s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  if(process.env.NODEVISION_MIDI_SCREENSHOT){const shot=await call('Page.captureScreenshot',{format:'png'},sessionId);await fs.writeFile(process.env.NODEVISION_MIDI_SCREENSHOT,Buffer.from(shot.data,'base64'));}
  const point=await evaluate(`(()=>{const b=document.querySelector('#nv-midi-appearance-settings [data-reset]');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x,y:point.y},sessionId);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:point.x,y:point.y},sessionId);
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:point.x,y:point.y},sessionId);
  if(await evaluate(`document.querySelector('#nv-midi-appearance-settings [data-scheme]').value`)!=='traditional')throw Error('Native reset click failed');
  await evaluate(`document.querySelector('#nv-midi-appearance-settings [data-scheme]').focus()`);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40},sessionId);
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'ArrowDown',code:'ArrowDown',windowsVirtualKeyCode:40},sessionId);
  if(await evaluate(`document.querySelector('#nv-midi-appearance-settings [data-scheme]').value`)!=='spectrum')throw Error('Native keyboard scheme selection failed');
  await call('Page.reload',{},sessionId);
  let ready=false;for(let i=0;i<200;i++){try{ready=await evaluate(`document.readyState==='complete'&&Boolean(document.querySelector('#app-shell'))&&performance.getEntriesByType('navigation')[0]?.type==='reload'`);}catch{}if(ready)break;await new Promise(r=>setTimeout(r,50));}if(!ready)throw Error('Reload did not complete');
  const persisted=await evaluate(`(async()=>{const pause=ms=>new Promise(r=>setTimeout(r,ms));const shell=document.querySelector('#app-shell');if(shell.classList.contains('hidden')){const f=document.querySelector('#login-form');f.elements.username.value='admin';f.elements.password.value='admin';f.requestSubmit();for(let i=0;i<400&&shell.classList.contains('hidden');i++)await pause(25);}const toolbar=await import('/panels/createToolbar.mjs');await toolbar.createToolbar();const workspace=await import('/panels/workspace.mjs');await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'cursor-empty.mid'});for(let i=0;i<100&&!document.querySelector('.panel-cell[data-id="VirtualMidiKeyboard"] [data-midi="60"]');i++)await pause(25);const model=await import('/PanelInstances/ControlPanels/MidiKeyboardAppearance.mjs');const key=document.querySelector('.panel-cell[data-id="VirtualMidiKeyboard"] [data-midi="60"]');const probe=document.createElement('span');probe.style.color=model.midiPitchColor(60,model.readMidiAppearance());return {scheme:model.readMidiAppearance().scheme,color:key?.style.backgroundColor,expected:probe.style.color};})()`);
  if(persisted.scheme!=='spectrum'||persisted.color!==persisted.expected)throw Error('Appearance did not survive page reload: '+JSON.stringify(persisted));
  console.log('NV_MIDI_APPEARANCE_NATIVE {"mouseReset":true,"keyboardScheme":true,"reload":true}');
 }
 if(process.env.NODEVISION_MIDI_BROWSER_TEST==='./midi-range-browser.mjs'){
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;};
  const point=await evaluate(`(()=>{const el=document.querySelector('[data-midi-score-pitch="60"]');el.scrollIntoView({block:'center',inline:'center'});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x,y:point.y},sessionId);
  await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:point.x,y:point.y},sessionId);
  await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:point.x,y:point.y},sessionId);
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Delete',code:'Delete',windowsVirtualKeyCode:46,modifiers:8},sessionId);
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Delete',code:'Delete',windowsVirtualKeyCode:46,modifiers:8},sessionId);
  const ticks=await evaluate(`(async()=>{const {parseMidiDocument}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs');return parseMidiDocument(window.getEditorMIDI()).notes.map(n=>n.on.tick)})()`);
  if(ticks.join()!=='0,96')throw Error('Native Shift+Delete did not remove selected range: '+JSON.stringify(ticks));
  console.log('NV_MIDI_RANGE_NATIVE {"mouseSelection":true,"shiftDelete":true}');
 }
 ws.close();
} finally {browser.kill();server.closeAllConnections?.();await new Promise(resolve=>server.close(resolve));await fs.rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100})}

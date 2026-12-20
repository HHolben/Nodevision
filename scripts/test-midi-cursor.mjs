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
  const beforeDisabled=await evaluate('window.__nvCompositionBrowser.notes().length');await touch(await target('[data-midi="60"]'));await evaluate('new Promise(r=>setTimeout(r,100))');
  if(await evaluate('window.__nvCompositionBrowser.notes().length')!==beforeDisabled||await evaluate('window.__nvCompositionBrowser.previewCount')!==0)throw Error('Rest mode allowed piano audition or insertion');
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

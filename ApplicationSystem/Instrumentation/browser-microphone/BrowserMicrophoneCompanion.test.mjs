// Verify loss and recovery diagnostics without opening a microphone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserMicrophoneCompanion } from './BrowserMicrophoneCompanion.mjs';

const flush = () => new Promise(resolve => setImmediate(resolve));
function fixture(responder) {
  const names=['release','deny-release','proposal','capture-status','requested-microphone','microphone','rate','duration'];
  const elements=Object.fromEntries(names.map(name=>[name,{textContent:'',disabled:false,value:'',selectedOptions:[{textContent:'Input'}],addEventListener(){}}]));
  const document={getElementById:id=>elements[id]};
  const authorization={state:'authorized',provider:{valid:true},invalidated:0,invalidate(){this.invalidated++;this.state='discovery-required';}};
  const acquisition={cancelled:0,refresh(){},async cancel(){this.cancelled++;}};
  let interval, now=1000;
  const saved={fetch:globalThis.fetch,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval,now:Date.now};
  globalThis.fetch=async (_url,options)=>responder(JSON.parse(options.body));
  globalThis.setInterval=fn=>{interval=fn;return 1;};globalThis.clearInterval=()=>{};Date.now=()=>now;
  const companion=createBrowserMicrophoneCompanion({document,authorization,acquisition:()=>acquisition});
  return {elements,authorization,acquisition,companion,tick:async ms=>{now+=ms;interval();await flush();await flush();},restore(){companion.dispose();globalThis.fetch=saved.fetch;globalThis.setInterval=saved.setInterval;globalThis.clearInterval=saved.clearInterval;Date.now=saved.now;}};
}
const json = value => ({ok:true,json:async()=>value});

test('a failed companion request explains recovery and a transient failure can recover', async () => {
  let offline=false; const f=fixture(()=>{if(offline)throw new TypeError('Failed to fetch');return json({requestedLabel:'Mic',proposal:null});});
  try {
    await flush();offline=true;await f.tick(60000);
    assert.match(f.elements['capture-status'].textContent,/retrying/i);assert.equal(f.companion.connected,true);
    await f.tick(5001);assert.equal(f.companion.connected,false);assert.equal(f.authorization.invalidated,1);
    assert.match(f.elements['capture-status'].textContent,/return to the WAV editor.*Authorize Microphone/i);
    assert.doesNotMatch(f.elements['capture-status'].textContent,/Failed to fetch/);
    offline=false;await f.tick(250);assert.equal(f.companion.connected,true);assert.match(f.elements['capture-status'].textContent,/restored/i);
  } finally {f.restore();}
});

test('an expired proposal discards pending work and names the recovery path', async () => {
  let offered=false;const f=fixture(body=>{
    if(body.action==='poll') {if(!offered){offered=true;return json({requestedLabel:'Mic',proposal:{id:'request',proposal:{documentId:'a.wav',revision:1,channels:1,sampleRate:48000,duration:1}}});}return json({requestedLabel:'Mic',proposal:null});}
    if(body.action==='check')return json({cancelled:true,state:'expired'});
    return json({ok:true});
  });
  try {await flush();await flush();assert.equal(f.acquisition.cancelled,1);assert.match(f.elements.proposal.textContent,/expired.*Return to the WAV editor/i);}
  finally {f.restore();}
});

test('a failed proposal check is not hidden by successful general polling', async () => {
  let offered=false;const f=fixture(body=>{
    if(body.action==='poll') {if(!offered){offered=true;return json({requestedLabel:'Mic',proposal:{id:'request',proposal:{documentId:'a.wav',revision:1,channels:1,sampleRate:48000,duration:1}}});}return json({requestedLabel:'Mic',proposal:null});}
    if(body.action==='check')return {ok:false};
    return json({ok:true});
  });
  try {await flush();await f.tick(6000);assert.equal(f.companion.connected,false);assert.equal(f.acquisition.cancelled,1);assert.match(f.elements['capture-status'].textContent,/Authorize Microphone/i);}
  finally {f.restore();}
});

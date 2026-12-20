// Verify loss and recovery diagnostics without opening a microphone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserMicrophoneCompanion } from './BrowserMicrophoneCompanion.mjs';

const flush = () => new Promise(resolve => setImmediate(resolve));
function fixture(responder, options = {}) {
  const names=['record','release','deny-release','proposal','capture-status','requested-microphone','microphone','channels','rate','duration'];
  const elements=Object.fromEntries(names.map(name=>[name,{textContent:'',disabled:false,value:'',selectedOptions:[{textContent:'Input'}],addEventListener(){}}]));
  const document={getElementById:id=>elements[id]};
  elements.channels.value='1';
  const authorization={state:'authorized',selected:{channels:1},provider:{valid:true},invalidated:0,invalidate(){this.invalidated++;this.state='discovery-required';}};
  const acquisition={cancelled:0,refresh(){},async cancel(){this.cancelled++;}};
  let interval, now=1000, cleared=0;
  const saved={fetch:globalThis.fetch,setInterval:globalThis.setInterval,clearInterval:globalThis.clearInterval,now:Date.now};
  globalThis.fetch=async (_url,options)=>responder(JSON.parse(options.body));
  globalThis.setInterval=fn=>{interval=fn;return 1;};globalThis.clearInterval=()=>{cleared++;};Date.now=()=>now;
  if (options.initialState) authorization.state=options.initialState;
  const companion=createBrowserMicrophoneCompanion({document,authorization,acquisition:()=>acquisition,onDisconnected:options.onDisconnected,embedded:options.embedded});
  return {elements,authorization,acquisition,companion,get cleared(){return cleared;},tick:async ms=>{now+=ms;interval();await flush();await flush();},restore(){companion.dispose();globalThis.fetch=saved.fetch;globalThis.setInterval=saved.setInterval;globalThis.clearInterval=saved.clearInterval;Date.now=saved.now;}};
}
const json = value => ({ok:true,json:async()=>value});

test('separate window explains waiting and later points to workspace status without claiming a request arrived', async () => {
  const f=fixture(()=>json({requestedLabel:'Mic',proposal:null}),{initialState:'selection-required'});
  try {
    await flush(); assert.equal(f.elements.proposal.textContent,'');
    f.authorization.state='authorized'; await f.tick(250);
    assert.match(f.elements.proposal.textContent,/Waiting for a recording request.*WAV editor.*confirm the review/i);
    await f.tick(15000);
    assert.match(f.elements.proposal.textContent,/Still waiting.*check the WAV editor status.*confirm its review/i);
    f.elements.proposal.textContent='Recording released to the requesting workspace. Review it in the WAV editor.';
    await f.tick(25000); assert.match(f.elements.proposal.textContent,/Recording released/);
  } finally {f.restore();}
});

test('separate-window waiting instructions are absent from the embedded surface', async () => {
  const f=fixture(()=>json({requestedLabel:'Mic',proposal:null}),{embedded:true});
  try {await flush();await f.tick(20000);assert.equal(f.elements.proposal.textContent,'');}
  finally {f.restore();}
});

test('heartbeat advertises the authorized output, including a stereo-to-mono mix', async () => {
  const sent=[]; const f=fixture(body=>{sent.push(body);return json({requestedLabel:'Mic',proposal:null});});
  try {
    await flush(); assert.equal(sent.at(-1).outputChannels,1); assert.equal(sent.at(-1).ready,true);
    f.authorization.selected={channels:2}; f.elements.channels.value='2'; await f.tick(250);
    assert.equal(sent.at(-1).outputChannels,2); assert.equal(sent.at(-1).ready,true);
    f.elements.channels.value='mix'; await f.tick(250);
    assert.equal(sent.at(-1).outputChannels,1); assert.equal(sent.at(-1).ready,true);
    f.authorization.selected={channels:1}; await f.tick(250);
    assert.equal(sent.at(-1).outputChannels,null); assert.equal(sent.at(-1).ready,false);
  } finally {f.restore();}
});

test('embedded recorder explains an unavailable draft and signals when valid settings are ready', async () => {
  const f=fixture(()=>json({requestedLabel:'Mic',proposal:null}),{embedded:true});
  try {
    await flush();
    f.companion.updateDraft(null, 'Return to the intended WAV editor and open Record Signal.');
    assert.match(f.elements['capture-status'].textContent,/Record is unavailable.*intended WAV editor.*Edit recording settings/);
    f.companion.updateDraft({documentId:'test.wav',revision:0,sampleRate:48000,duration:3,channels:2,mode:'append',startFrame:0,destination:0});
    assert.match(f.elements['capture-status'].textContent,/Preparing recording settings/);
    await f.tick(800); await new Promise(resolve=>setTimeout(resolve,850));
    assert.equal(f.companion.draftReady,true);
    assert.match(f.elements['capture-status'].textContent,/Ready to record.*click Record/);
    f.elements.record.disabled=true;f.companion.updateDraft(f.companion.draft);
    assert.doesNotMatch(f.elements['capture-status'].textContent,/click Record/);
    f.companion.updateDraft({documentId:'test.wav',revision:0,sampleRate:0,duration:3,channels:2,mode:'append',startFrame:0,destination:0});
    assert.match(f.elements['capture-status'].textContent,/Record is unavailable.*Check the recording settings/);
  } finally {f.restore();}
});

test('a refused isolated connection stops polling and explains how to reconnect', async () => {
  let offline=false,calls=0; const f=fixture(()=>{calls++;if(offline)throw new TypeError('Failed to fetch');return json({requestedLabel:'Mic',proposal:null});});
  try {
    await flush();offline=true;await f.tick(60000);
    assert.equal(f.companion.connected,false);assert.equal(f.authorization.invalidated,1);assert.ok(f.cleared>0);
    assert.match(f.elements['capture-status'].textContent,/return to the WAV editor.*Authorize Microphone/i);
    assert.doesNotMatch(f.elements['capture-status'].textContent,/Failed to fetch/);
    const stoppedAt=calls;offline=false;await f.tick(250);assert.equal(calls,stoppedAt,'a dead origin is not polled again');
  } finally {f.restore();}
});

test('a connection lost before authorization releases the embedded shell for a new session', async () => {
  let notified=0;
  const f=fixture(()=>{throw new TypeError('Failed to fetch');},{initialState:'discovery-required',embedded:true,onDisconnected:()=>{notified++;}});
  try {await flush();assert.equal(f.companion.connected,false);assert.equal(notified,1);assert.match(f.elements['capture-status'].textContent,/Authorize Microphone.*new session/i);await f.tick(250);assert.equal(notified,1);}
  finally {f.restore();}
});

test('an expired proposal discards pending work and names the recovery path', async () => {
  let offered=false;const f=fixture(body=>{
    if(body.action==='poll') {if(!offered){offered=true;return json({requestedLabel:'Mic',proposal:{id:'request',proposal:{documentId:'a.wav',revision:1,channels:1,sampleRate:48000,duration:1}}});}return json({requestedLabel:'Mic',proposal:null});}
    if(body.action==='check')return json({cancelled:true,state:'expired'});
    return json({ok:true});
  });
  try {await flush();await flush();assert.equal(f.acquisition.cancelled,1);assert.match(f.elements.proposal.textContent,/expired.*Return to the WAV editor/i);assert.doesNotMatch(f.elements['capture-status'].textContent,/Ready to record/i);await f.tick(20000);assert.match(f.elements.proposal.textContent,/expired.*Return to the WAV editor/i);}
  finally {f.restore();}
});

test('a failed request does not leave a stale instruction to press Record', async () => {
  let offered=false; const f=fixture(body=>{
    if(body.action==='poll') {if(!offered){offered=true;return json({requestedLabel:'Mic',proposal:{id:'request',proposal:{documentId:'a.wav',revision:1,channels:1,sampleRate:48000,duration:1}}});}return json({requestedLabel:'Mic',proposal:null});}
    return json({cancelled:false});
  });
  try {await flush();await flush();await f.companion.failed('acquisition');assert.match(f.elements.proposal.textContent,/failed.*WAV editor/i);assert.doesNotMatch(f.elements.proposal.textContent,/press Record/i);await f.tick(20000);assert.match(f.elements.proposal.textContent,/failed/i);}
  finally {f.restore();}
});

test('a new separate-window request replaces the previous failure only once', async () => {
  let offer=1;
  const proposal=id=>({id,proposal:{documentId:'a.wav',revision:1,channels:1,sampleRate:48000,duration:1}});
  const f=fixture(body=>{
    if(body.action==='poll') {const next=offer;offer=0;return json({requestedLabel:'Mic',proposal:next?proposal(`request-${next}`):null});}
    return json({cancelled:false});
  });
  try {
    await flush();await flush();await f.companion.failed('acquisition');
    f.elements['capture-status'].textContent='Acquisition failed: browser reported 2 channels.';
    await f.tick(250);assert.match(f.elements['capture-status'].textContent,/Acquisition failed/);
    offer=2;await f.tick(250);
    assert.match(f.elements['capture-status'].textContent,/New recording request received.*channel selection/i);
    await f.companion.started();
    f.elements['capture-status'].textContent='recording: 100 frames';
    await f.tick(250);assert.equal(f.elements['capture-status'].textContent,'recording: 100 frames');
    f.companion.onCaptureChange({state:'review'});await flush();
    f.elements['capture-status'].textContent='Recording finished: 200 frames.';
    await f.tick(250);assert.equal(f.elements['capture-status'].textContent,'Recording finished: 200 frames.');
    assert.equal(f.elements.release.disabled,false);
  } finally {f.restore();}
});

test('finished recording points to the explicit release action', async () => {
  let offered=false;
  const f=fixture(body=>{
    if(body.action==='poll') {if(!offered){offered=true;return json({requestedLabel:'Mic',proposal:{id:'request',proposal:{documentId:'a.wav',revision:1,channels:1,sampleRate:48000,duration:1}}});}return json({requestedLabel:'Mic',proposal:null});}
    return json({cancelled:false});
  },{embedded:true});
  try {
    await flush();await flush();await f.companion.started();f.companion.onCaptureChange({state:'review'});await flush();
    assert.match(f.elements.proposal.textContent,/Recording finished.*Use recording in WAV editor.*Apply recording/i);
    assert.equal(f.elements.release.disabled,false);
  } finally {f.restore();}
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

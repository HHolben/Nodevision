// The microphone chooser remains locked until cancellation has revoked its selection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMicrophoneAcquisitionUi, microphoneCaptureStatus } from './MicrophoneAcquisitionUi.mjs';

test('a stereo track returned for explicit mono input gives a concrete reauthorization path', () => {
  const failure = 'Requested 1 microphone channel(s); browser reported 2. Select an explicitly compatible configuration.';
  const message = microphoneCaptureStatus(failure, { embedded: true, channelMode: '1', authorizedChannels: 1 });
  assert.match(message, /Close the microphone panel.*Authorize Microphone.*Stereo input, average to mono.*authorize.*Record/i);
  assert.match(microphoneCaptureStatus(failure, { embedded: false, channelMode: '1', authorizedChannels: 1 }), /Close the microphone window/);
  assert.match(microphoneCaptureStatus(failure, { embedded: false, channelMode: 'mono', authorizedChannels: 1 }), /Stereo input, average to mono.*authorize.*Record/i);
  assert.equal(microphoneCaptureStatus(failure, { embedded: true, channelMode: 'mix', authorizedChannels: 2 }), failure);
  assert.equal(microphoneCaptureStatus('Permission denied.', { embedded: true, channelMode: '1', authorizedChannels: 1 }), 'Permission denied.');
});

test('cancellation locks discovery until the old authorization is invalidated',async()=>{
  const ids=['record','stop','cancel','discover','microphone','authorize','channels','rate','duration','preview','capture-status'];
  const elements=Object.fromEntries(ids.map(id=>[id,{disabled:false,value:id==='microphone'?'old-mic':'1',dataset:{},addEventListener(){},getContext(){return {clearRect(){}};},width:100,height:50}]));
  const document={getElementById:id=>elements[id]}, authorization={state:'authorized',invalidate(){this.state='discovery-required';}};
  const ui=createMicrophoneAcquisitionUi({document,authorization,remote:{connected:true,proposal:{}}});
  const pending=ui.cancel();assert.equal(ui.cancel(),pending);assert.equal(elements.discover.disabled,true);assert.equal(elements.authorize.disabled,true);
  await pending;assert.equal(authorization.state,'discovery-required');assert.equal(elements.discover.disabled,false);assert.equal(elements.authorize.disabled,true);ui.dispose();
});

test('embedded capture rejects a proposal that differs from the reviewed settings', async () => {
  const ids=['record','stop','cancel','discover','microphone','authorize','channels','rate','duration','preview','capture-status'], handlers={};
  const elements=Object.fromEntries(ids.map(id=>[id,{disabled:false,value:id==='channels'?'2':'1',dataset:{},addEventListener(type,fn){handlers[`${id}:${type}`]=fn;},getContext(){return {clearRect(){}};},width:100,height:50}]));
  const draft={documentId:'owner.wav',revision:1,sampleRate:48000,duration:5,channels:2,mode:'append',startFrame:0,destination:0};
  const failures=[], selected={runtimeId:'mic',channels:2};let requested=0, providers=0;
  const authorization={state:'authorized',selected,provider:{createProvider(){providers++;}},invalidate(){}};
  const remote={connected:true,draftReady:true,draft,proposal:{...draft,duration:4},async failed(stage){failures.push(stage);}};
  const ui=createMicrophoneAcquisitionUi({document:{getElementById:id=>elements[id]},authorization,remote,requestProposal(){requested++;}});
  await handlers['record:click']({isTrusted:false});assert.equal(requested,0);assert.equal(providers,0);
  await handlers['record:click']({isTrusted:true});assert.equal(requested,1);assert.equal(providers,0);
  assert.deepEqual(failures,['acquisition']);assert.match(elements['capture-status'].textContent,/settings changed/i);ui.dispose();
});

test('focus loss aborts a pending embedded recording before acquisition', async () => {
  const ids=['record','stop','cancel','discover','microphone','authorize','channels','rate','duration','preview','capture-status'], handlers={};
  const elements=Object.fromEntries(ids.map(id=>[id,{disabled:false,value:id==='channels'?'2':'1',dataset:{},addEventListener(type,fn){handlers[`${id}:${type}`]=fn;},getContext(){return {clearRect(){}};},width:100,height:50}]));
  const draft={documentId:'owner.wav',revision:1,sampleRate:48000,duration:5,channels:2,mode:'append',startFrame:0,destination:0};
  let focus=false, requested=0, providers=0, failures=0;
  const selected={runtimeId:'mic',channels:2}, authorization={state:'authorized',selected,provider:{createProvider(){providers++;}},invalidate(){this.state='discovery-required';}};
  const remote={connected:true,draftReady:true,draft,async failed(){failures++;}};
  const ui=createMicrophoneAcquisitionUi({document:{getElementById:id=>elements[id],hasFocus:()=>focus},authorization,remote,requestProposal(){requested++;}});
  await handlers['record:click']({isTrusted:true});assert.equal(requested,0);assert.equal(providers,0);
  focus=true;const pending=handlers['record:click']({isTrusted:true});assert.equal(requested,1);
  focus=false;assert.equal(await ui.interrupt(),true);await pending;
  assert.equal(providers,0);assert.equal(authorization.state,'discovery-required');assert.ok(failures>=1);
  assert.equal(await ui.interrupt(),false);ui.dispose();
});

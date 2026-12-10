// Nodevision/ApplicationSystem/public/DeviceManagement/MicrophonePcmGraphStartup.test.mjs
// Verify the capture worklet cannot start before its context resumes or after cancellation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startMicrophonePcmGraph } from './MicrophonePcmGraph.mjs';

function fixture({ graphMode = 'standard', supportsSilent = false } = {}) {
  const track = new EventTarget(); track.readyState = 'live';
  track.getSettings = () => ({deviceId:'generated',channelCount:1});
  track.stop = () => { track.readyState = 'ended'; };
  const stream = {getTracks:() => [track],getAudioTracks:() => [track]};
  const messages = [], errors = [], updates = []; let resume, context, nodeOptions;
  class Context {
    constructor(options) { context = this; this.sampleRate = 48000; this.state = 'suspended'; this.destination = {}; this.sinkId = supportsSilent ? options.sinkId : undefined; this.audioWorklet = {addModule:async () => {}}; }
    createMediaStreamSource() { return {connect() {},disconnect() {}}; }
    resume() { return new Promise(resolve => { resume = () => { if (this.state !== 'closed') this.state = 'running'; resolve(); }; }); }
    close() { this.state = 'closed'; return Promise.resolve(); }
  }
  class WorkletNode {
    constructor(context, name, options) { nodeOptions = options; this.port = {onmessage:null,postMessage:message => messages.push({type:message.type,state:context.state}),close() {}}; }
    connect() {} disconnect() {}
  }
  const abort = new AbortController();
  const pending = startMicrophonePcmGraph({ config:{channelIds:['left'],sampleRate:48000,maxFrames:128,unit:'normalized',encoding:'float32'},
    signal:abort.signal,onBatch() {},onError(error) { errors.push(error.message); abort.abort(); },deviceId:'generated',audioProcessing:{},graphMode,update(value) { updates.push(value); },
    environment:{isSecureContext:true,AudioContext:Context,AudioWorkletNode:WorkletNode,navigator:{mediaDevices:{getUserMedia:async () => stream}}} });
  return {track,messages,errors,abort,pending,get nodeOptions() { return nodeOptions; },async ready() { while (!resume) await new Promise(resolve => setImmediate(resolve)); },async warming() { while (!updates.some(value => value.state === 'warming')) await new Promise(resolve => setImmediate(resolve)); },resume:() => resume(),suspend() { context.state = 'suspended'; context.onstatechange(); }};
}

test('capture begins only after the AudioContext is running', async () => {
  const f = fixture(); await f.ready();
  assert.deepEqual(f.messages, []);
  assert.equal(f.nodeOptions.channelCountMode, 'max'); assert.equal(f.nodeOptions.channelInterpretation, 'discrete');
  f.resume(); const running = await f.pending;
  assert.deepEqual(f.messages[0], {type:'start',state:'running'});
  await running.stop(); assert.equal(f.track.readyState, 'ended');
});

test('cancellation while resume is pending never starts capture', async () => {
  const f = fixture(); await f.ready(); f.abort.abort(); f.resume();
  await assert.rejects(f.pending, /cancelled/);
  assert.equal(f.track.readyState, 'ended');
  assert.equal(f.messages.some(message => message.type === 'start'), false);
});

test('explicit no-output warmup delays recording and remains cancellable', async () => {
  const f = fixture({ graphMode:'silent-warmup', supportsSilent:true }); await f.ready(); f.resume();
  await new Promise(resolve => setTimeout(resolve, 20)); assert.equal(f.messages.some(message => message.type === 'start'), false);
  f.abort.abort(); await assert.rejects(f.pending, /cancelled/);
  assert.equal(f.track.readyState, 'ended'); assert.equal(f.messages.some(message => message.type === 'start'), false);
});

test('explicit no-output warmup starts only after the delay and fails closed when unsupported', async () => {
  const missing = fixture({ graphMode:'silent-warmup' }); await assert.rejects(missing.pending, /does not support/);
  assert.equal(missing.track.readyState, 'ended'); assert.equal(missing.messages.some(message => message.type === 'start'), false);
  const f = fixture({ graphMode:'silent-warmup', supportsSilent:true }); await f.ready(); f.resume();
  const running = await f.pending; assert.deepEqual(f.messages[0], {type:'start',state:'running'}); await running.stop();
});

test('a suspended context during warmup faults and cannot start the worklet', async () => {
  const f = fixture({ graphMode:'silent-warmup', supportsSilent:true }); await f.ready(); f.resume(); await f.warming();
  f.suspend(); await assert.rejects(f.pending, /cancelled/);
  assert.match(f.errors[0], /suspended/); assert.equal(f.track.readyState, 'ended');
  assert.equal(f.messages.some(message => message.type === 'start'), false);
});

test('a track ending during warmup faults and cannot start the worklet', async () => {
  const f = fixture({ graphMode:'silent-warmup', supportsSilent:true }); await f.ready(); f.resume(); await f.warming();
  f.track.dispatchEvent(new Event('ended')); await assert.rejects(f.pending, /cancelled/);
  assert.match(f.errors[0], /track ended/); assert.equal(f.track.readyState, 'ended');
  assert.equal(f.messages.some(message => message.type === 'start'), false);
});

// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPlaybackEngine.test.mjs
// These tests exercise playback scheduling and mixer routing with a deterministic simulated Web Audio clock. They verify simultaneous notes, timed program routing, transport cancellation, and audio resource disposal without requiring a sound device.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMidiPlaybackEngine } from './MidiPlaybackEngine.mjs';
import { createMidiMixerState } from './MidiMixerState.mjs';
// Simulate Web Audio resources while preserving voice and gain observations.
class Param {
  constructor() { this.value = 1; this.changes = []; }
  setValueAtTime(value, time) { this.value = value; this.changes.push([value,time]); }
  linearRampToValueAtTime(value, time) { this.changes.push([value,time]); }
  exponentialRampToValueAtTime(value, time) { this.changes.push([value,time]); }
  setTargetAtTime(value, time) { this.value = value; this.changes.push([value,time]); }
  cancelScheduledValues() {} cancelAndHoldAtTime() {}
}
class Node {
  constructor() { this.gain = new Param(); this.frequency = new Param(); }
  connect(other) { this.destination = other; return other; } disconnect() { this.disconnected = true; }
  start(time) { this.started = time; } stop(time) { this.stopped = time; }
}
class Context {
  constructor() { this.currentTime = 0; this.state = 'running'; this.destination = new Node(); this.oscillators = []; this.gains = []; Context.last = this; }
  createGain() { const node = new Node(); this.gains.push(node); return node; }
  createOscillator() { const node = new Node(); this.oscillators.push(node); return node; }
  close() { this.state = 'closed'; return Promise.resolve(); }
}
test('simultaneous notes schedule independent voices and local gain changes without changing the document', async () => {
  globalThis.AudioContext = Context;
  const e = (id,tick,order,data) => ({ id,tick,order,data });
  const track = { index:0, events:[e(1,0,0,[192,42]),e(2,0,1,[144,60,100]),e(3,0,2,[144,64,90]),e(4,96,3,[128,60,0]),e(5,96,4,[128,64,0]),e(6,192,5,[255,47,0])] };
  const doc = { format:0, division:96, tracks:[track], notes:[], modified:false };
  const state = createMidiMixerState(doc), mixer = { gain:i=>state.gain(doc.tracks[i]), subscribe:fn=>state.subscribe(fn) };
  const engine = createMidiPlaybackEngine({ document:()=>doc, mixer });
  await engine.play(); assert.equal(engine.status().status,'playing'); assert.equal(Context.last.oscillators.length,6);
  assert.equal(engine.status().activeVoices,2); assert.equal(Context.last.oscillators[0].type,'sawtooth');
  state.set(track,{mute:true}); assert.ok(Context.last.gains.some(node=>node.gain.value===0)); assert.equal(doc.modified,false);
  engine.pause(); assert.equal(engine.status().status,'paused'); assert.equal(engine.status().activeVoices,0);
  engine.seek(96); assert.equal(engine.status().tick,96); await engine.play(); engine.stop();
  engine.dispose(); assert.equal(Context.last.state,'closed'); delete globalThis.AudioContext;
});
test('shared channel program, controllers and sustain are processed at their event times', async () => {
  globalThis.AudioContext = Context;
  const e = (id,tick,order,data) => ({ id,tick,order,data });
  const first = { index:0, events:[e(1,0,0,[192,42]),e(2,0,1,[176,64,127]),e(3,0,2,[144,60,100]),e(4,10,3,[128,60,0]),e(5,10,4,[176,7,64]),e(6,20,5,[192,9]),e(7,48,6,[176,64,0]),e(8,192,7,[255,47,0])] };
  const second = { index:1, events:[e(9,24,0,[144,67,90]),e(10,80,1,[128,67,0])] };
  const doc = { format:1, division:96, tracks:[first,second], notes:[] };
  const state = createMidiMixerState(doc), mixer = { gain:i=>state.gain(doc.tracks[i]), subscribe:fn=>state.subscribe(fn) };
  const engine = createMidiPlaybackEngine({ document:()=>doc, mixer });
  await engine.play(); const ctx=Context.last;
  assert.equal(ctx.oscillators.length,3); assert.equal(ctx.oscillators[0].type,'sawtooth');
  assert.equal(ctx.oscillators[0].stopped,undefined);
  assert.ok(ctx.gains.some(node=>Math.abs(node.gain.value-64/127)<.001));
  ctx.currentTime=.05; await new Promise(resolve=>setTimeout(resolve,35));
  assert.equal(ctx.oscillators.length,6); assert.equal(ctx.oscillators[3].type,'sine');
  ctx.currentTime=.2; await new Promise(resolve=>setTimeout(resolve,35));
  assert.ok(Number.isFinite(ctx.oscillators[0].stopped));
  engine.dispose(); delete globalThis.AudioContext;
});
test('pausing while sample preparation is pending preserves position and cancels stale playback', async () => {
  globalThis.AudioContext = Context;
  const track={index:0,events:[{id:1,tick:0,order:0,data:[144,60,90]},{id:2,tick:96,order:1,data:[128,60,0]}]};
  const doc={format:0,division:96,tracks:[track],notes:[]},state=createMidiMixerState(doc);
  let finish;const instrumentProvider={prepare:()=>new Promise(resolve=>{finish=resolve}),start:()=>{throw Error('stale preparation started a voice')}};
  const engine=createMidiPlaybackEngine({document:()=>doc,mixer:{gain:i=>state.gain(doc.tracks[i]),subscribe:fn=>state.subscribe(fn)},instrumentProvider});
  const playing=engine.play();assert.equal(engine.status().status,'playing');Context.last.currentTime=4;engine.pause();assert.equal(engine.status().seconds,0);
  finish();await playing;assert.equal(engine.status().status,'paused');assert.equal(engine.status().activeVoices,0);
  engine.dispose();delete globalThis.AudioContext;
});
test('configured voice limit releases the oldest voice during chords and preview', async () => {
  globalThis.AudioContext = Context;
  const track={index:0,events:[{id:1,tick:0,order:0,data:[144,60,90]},{id:2,tick:0,order:1,data:[144,64,90]},{id:3,tick:96,order:2,data:[128,60,0]},{id:4,tick:96,order:3,data:[128,64,0]}]};
  const doc={format:0,division:96,tracks:[track],notes:[]},state=createMidiMixerState(doc);
  const engine=createMidiPlaybackEngine({document:()=>doc,mixer:{gain:i=>state.gain(doc.tracks[i]),subscribe:fn=>state.subscribe(fn)},voiceLimit:1});
  await engine.play();assert.equal(engine.status().activeVoices,1);assert.ok(Number.isFinite(Context.last.oscillators[0].stopped));
  const release=engine.preview(72,0);assert.equal(engine.status().activeVoices,1);release();engine.dispose();delete globalThis.AudioContext;
});
test('track gain and instrument overrides remain independent on a shared channel', async () => {
  globalThis.AudioContext = Context;
  const e = (id, tick, order, data) => ({ id, tick, order, data });
  const tracks = [
    { index: 0, events: [e(1, 0, 0, [192, 0]), e(2, 0, 1, [144, 60, 90]), e(3, 96, 2, [128, 60, 0])] },
    { index: 1, events: [e(4, 0, 0, [144, 60, 80]), e(5, 96, 1, [128, 60, 0])] },
  ];
  const doc = { format: 1, division: 96, tracks, notes: [] }, starts = [], releases = [];
  const provider = { prepare: async () => {}, start: (ctx, gain, options) => { starts.push({ gain, ...options }); return { release: time => releases.push(time) }; } };
  const engine = createMidiPlaybackEngine({ document: () => doc, mixer: { gain: track => track === 0 ? 0 : 1, subscribe: () => () => {} }, instrumentProvider: provider, programOverride: track => track === 1 ? 42 : null });
  await engine.play();
  assert.equal(starts.length, 2); assert.equal(starts[0].gain.destination.gain.value, 0); assert.equal(starts[1].gain.destination.gain.value, 1);
  assert.equal(starts[0].program, 0); assert.equal(starts[1].program, 42); assert.equal(starts[0].pitch, starts[1].pitch);
  Context.last.currentTime = .45; await new Promise(resolve => setTimeout(resolve, 35));
  assert.equal(releases.length, 2); engine.dispose(); delete globalThis.AudioContext;
});
test('inaudible tracks do not consume voices or silence selected tracks sharing a channel', async () => {
  globalThis.AudioContext = Context;
  const event = (id,tick,order,data) => ({id,tick,order,data});
  const tracks = [
    {index:0,events:[event(1,0,0,[255,81,3,7,161,32]),event(2,0,1,[144,60,90]),event(3,96,2,[128,60,0])]},
    {index:1,events:[event(4,0,0,[144,64,70]),event(5,96,1,[128,64,0])]},
  ];
  const doc={format:1,division:96,tracks,notes:[]}, starts=[];
  const provider={prepare:async()=>{},start:(ctx,gain,options)=>{starts.push(options);return {release(){}};}};
  const engine=createMidiPlaybackEngine({document:()=>doc,mixer:{gain:()=>1,subscribe:()=>()=>{}},instrumentProvider:provider,trackAudible:track=>track===1,programOverride:track=>track===1?42:null,voiceLimit:1});
  await engine.play();assert.equal(starts.length,1);assert.equal(starts[0].pitch,64);assert.equal(starts[0].program,42);assert.equal(starts[0].when,0);
  Context.last.currentTime=.25;assert.equal(engine.status().tick,48);engine.dispose();delete globalThis.AudioContext;
});

// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiSampleManifest.test.mjs
// These tests cover multisample schema validation, safe relative paths, zone selection, and bounded sample caching. They use generated data and do not rely on third-party audio assets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateSampleManifest, selectSampleZone } from './MidiSampleManifest.mjs';
import { createMidiSampleCache } from './MidiSampleCache.mjs';
const make = file => ({format:'nodevision-multisample',version:1,name:'Test',instruments:[{program:42,samples:[{file,rootNote:48,lowNote:40,highNote:55,velocityMin:1,velocityMax:80},{file:'loud.wav',rootNote:52,lowNote:40,highNote:60,velocityMin:81,velocityMax:127}]}]});
test('manifest validates ranges, loop points and paths; selection respects key and velocity',()=>{
 const instrument=validateSampleManifest(make('soft.wav')).instruments[0];
 assert.equal(selectSampleZone(instrument,50,50).file,'soft.wav');assert.equal(selectSampleZone(instrument,50,100).file,'loud.wav');assert.equal(selectSampleZone(instrument,80,50),null);
 for(const path of ['../escape.wav','/root.wav','x/%2e%2e/a.wav','https://x/a.wav','x\\a.wav'])assert.throws(()=>validateSampleManifest(make(path)),/path/);
 const broken=make('soft.wav');broken.instruments[0].samples[0].loop=true;assert.throws(()=>validateSampleManifest(broken),/Loop/);
});
test('cache deduplicates decode, evicts least-recently-used buffers and invalidates',async()=>{
 const cache=createMidiSampleCache(16),blob=new Blob([new Uint8Array([1])]);let count=0;
 const ctx={decodeAudioData:async()=>{count++;return {length:2,numberOfChannels:1}}};
 const [a,b]=await Promise.all([cache.load('a',blob,ctx),cache.load('a',blob,ctx)]);assert.equal(a,b);assert.equal(count,1);
 await cache.load('b',blob,ctx);cache.get('a');await cache.load('c',blob,ctx);assert.equal(cache.get('b'),null);cache.invalidate('a');assert.equal(cache.stats().bytes,8);
});
test('invalidation prevents an in-flight decode from repopulating the cache',async()=>{
 const cache=createMidiSampleCache(16),blob=new Blob([new Uint8Array([1])]);let finish;
 const pending=cache.load('library:sample',blob,{decodeAudioData:()=>new Promise(resolve=>{finish=resolve})});
 while(!finish)await Promise.resolve();cache.invalidate('library:');finish({length:2,numberOfChannels:1});await pending;
 assert.equal(cache.get('library:sample'),null);await assert.rejects(()=>cache.load('large',blob,{decodeAudioData:async()=>({length:9,numberOfChannels:1})}),/cache limit/);
});

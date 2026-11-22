import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createScoreLayout, visibleSystemRange, systemForNote } from './MidiScoreLayout.mjs';
test('partitions all notes and locates arbitrary ranges', () => {
 const entries=Array.from({length:50000},(_,i)=>({duration:['w','h','q','8'][i%4]}));
 const layout=createScoreLayout(entries,300);
 assert.equal(layout.systems[0].start,0); assert.equal(layout.systems.at(-1).end,entries.length);
 for(const i of [0,1,127,1000,10000,49999]) { const row=layout.systems[systemForNote(layout,i)]; assert.ok(row.start<=i&&i<row.end); }
 assert.equal(systemForNote(layout,50000),-1);
 const range=visibleSystemRange(layout,132*100,400); assert.ok(range.end-range.first<10);
});
test('layout responds to duration and width', () => {
 const entries=Array.from({length:12},()=>({duration:'8'}));
 const original=createScoreLayout(entries,180); entries[0].duration='w';
 const changed=createScoreLayout(entries,180); assert.ok(changed.systems.length>original.systems.length);
 assert.ok(createScoreLayout(entries,500).systems.length<changed.systems.length);
});

test('incremental duration reflow matches complete rebuild after randomized edits', async () => {
 const {updateScoreLayoutDurations}=await import('./MidiScoreLayout.mjs');let seed=72831;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
 const entries=Array.from({length:5000},()=>({duration:['8','q','h','w'][random(4)]})), width=580;
 const layout=createScoreLayout(entries,width);
 for(let step=0;step<500;step++){
  const indices=Array.from({length:1+random(4)},()=>random(entries.length));
  for(const i of indices)entries[i].duration=['8','q','h','w'][random(4)];
  updateScoreLayoutDurations(layout,entries,width,indices);
  assert.deepEqual(layout,createScoreLayout(entries,width));
 }
});
test('incremental reflow retains systems outside the changed range', async () => {
 const {updateScoreLayoutDurations}=await import('./MidiScoreLayout.mjs');
 const entries=Array.from({length:2000},()=>({duration:'q'})), layout=createScoreLayout(entries,250);
 const earlier=layout.systems[0], later=layout.systems.at(-1);entries[500].duration='h';
 const result=updateScoreLayoutDurations(layout,entries,250,[500]);
 assert.equal(layout.systems[0],earlier);assert.equal(layout.systems.at(-1),later);assert.ok(result.last-result.first<10);
 assert.deepEqual(layout,createScoreLayout(entries,250));
});

test('incremental insertion and deletion match full layout through long mixed edits', async () => {
 const {updateScoreLayoutStructure,updateScoreLayoutDurations}=await import('./MidiScoreLayout.mjs');let seed=1872;const random=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n;};
 const entries=Array.from({length:3000},()=>({duration:['8','q','h','w'][random(4)]})), width=580, layout=createScoreLayout(entries,width);
 for(let step=0;step<700;step++){
  const action=random(3);
  if(action===0 || !entries.length){const at=random(entries.length+1);entries.splice(at,0,{duration:['8','q','h','w'][random(4)]});updateScoreLayoutStructure(layout,entries,width,at,0,1);}
  else if(action===1){const at=random(entries.length);entries.splice(at,1);updateScoreLayoutStructure(layout,entries,width,at,1,0);}
  else {const at=random(entries.length);entries[at].duration=['8','q','h','w'][random(4)];updateScoreLayoutDurations(layout,entries,width,[at]);}
  assert.deepEqual(layout,createScoreLayout(entries,width));
 }
});
test('structural layout keeps reconverged system objects', async () => {
 const {updateScoreLayoutStructure}=await import('./MidiScoreLayout.mjs');
 const entries=Array.from({length:400},()=>({duration:'q'})),layout=createScoreLayout(entries,200);
 const before=layout.systems[0];entries.splice(200,0,{duration:'8'});
 const result=updateScoreLayoutStructure(layout,entries,200,200,0,1);
 assert.equal(layout.systems[0],before);assert.ok(result.first>0);assert.deepEqual(layout,createScoreLayout(entries,200));
});
test('reconverged downstream systems survive an inserted row', async () => {
 const {updateScoreLayoutStructure}=await import('./MidiScoreLayout.mjs');
 const entries=Array.from({length:600},()=>({duration:'w'})), layout=createScoreLayout(entries,160);
 const downstream=layout.systems[500]; entries.splice(200,0,{duration:'w'});
 const result=updateScoreLayoutStructure(layout,entries,160,200,0,1);
 assert.ok(result.oldResume<500); assert.equal(layout.systems[501],downstream);
 assert.equal(downstream.start,501); assert.deepEqual(layout,createScoreLayout(entries,160));
});

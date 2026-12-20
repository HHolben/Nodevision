// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiSlurs.mjs
// This module stores slurs as versioned sequencer-specific MIDI metadata linked to two unambiguous notes in one track. It prepares reversible slur creation and endpoint updates without changing sounding events or unrelated metadata.
const PREFIX='Nodevision:notation:1:slur:';
const encoder=new TextEncoder();
const markersByTrack=new WeakMap();
function vlq(value) { const bytes=[value&127];while((value=Math.floor(value/128)))bytes.unshift((value&127)|128);return bytes; }
export function slurData(end,startPitch,startChannel,endPitch,endChannel) {
  const payload=[0x7d,...encoder.encode(`${PREFIX}${end}:${startPitch}:${startChannel}:${endPitch}:${endChannel}`)];
  return [255,127,...vlq(payload.length),...payload];
}
function decode(event,includeDeleted=false) {
  const data=event.data;if((event.deleted&&!includeDeleted) || data[0]!==255 || data[1]!==127)return null;
  let i=2,size=0,count=0,b;do{if(i>=data.length||++count>4)return null;b=data[i++];size=size*128+(b&127);}while(b&128);
  if(size!==data.length-i || data[i++]!==0x7d)return null;
  const text=new TextDecoder().decode(Uint8Array.from(data.slice(i)));
  if(!text.startsWith(PREFIX))return null;
  const match=/^(\d+):(\d+):(\d+):(\d+):(\d+)$/.exec(text.slice(PREFIX.length));if(!match)return null;
  const [end,startPitch,startChannel,endPitch,endChannel]=match.slice(1).map(Number);
  if(!Number.isSafeInteger(end)||end<=event.tick||startPitch>127||endPitch>127||startChannel>15||endChannel>15)return null;
  return {end,startPitch,startChannel,endPitch,endChannel};
}
function matches(note,tick,pitch,channel) { return !note.on.deleted&&!note.off.deleted&&note.on.tick===tick&&note.on.data[1]===pitch&&(note.on.data[0]&15)===channel; }
export function slursForTrack(doc,track) {
  let cache=markersByTrack.get(track);
  if(!cache || cache.length!==track.events.length){cache={length:track.events.length,events:track.events.filter(event=>decode(event,true))};markersByTrack.set(track,cache);}
  if(!cache.events.length)return [];
  const notes=doc.notes.filter(note=>note.track===track), result=[];
  for(const event of cache.events) {
    const data=decode(event);if(!data)continue;
    const first=notes.filter(note=>matches(note,event.tick,data.startPitch,data.startChannel));
    const last=notes.filter(note=>matches(note,data.end,data.endPitch,data.endChannel));
    if(first.length===1&&last.length===1)result.push({event,start:first[0],end:last[0]});
  }
  return result;
}
function validateEndpoint(doc,note) {
  if(!note || !doc.tracks.includes(note.track) || note.on.deleted || note.off.deleted || !doc.noteSet.has(note))throw Error('Select two existing notes.');
  const same=doc.notes.filter(item=>item.track===note.track&&matches(item,note.on.tick,note.on.data[1],note.on.data[0]&15));
  if(same.length!==1)throw Error('A slur endpoint is ambiguous because identical notes overlap.');
}
export function prepareSlurChange(doc,notes) {
  if(notes.length!==2)throw Error('Select exactly two notes to add or remove a slur.');
  const [start,end]=notes.slice().sort((a,b)=>a.on.tick-b.on.tick);
  validateEndpoint(doc,start);validateEndpoint(doc,end);
  if(start.track!==end.track || start.on.tick>=end.on.tick)throw Error('Select two notes at different times in the same track.');
  const track=start.track,existing=slursForTrack(doc,track).find(item=>item.start===start&&item.end===end);
  const event=existing?.event || {id:doc.nextId++,tick:start.on.tick,order:track.nextOrder++,data:slurData(end.on.tick,start.on.data[1],start.on.data[0]&15,end.on.data[1],end.on.data[0]&15),deleted:true};
  const before=!!event.deleted,after=!!existing;
  return {kind:'slur',track,apply(forward) {
    validateEndpoint(doc,start);validateEndpoint(doc,end);
    if(!track.events.includes(event)) { if(!forward||existing)throw Error('Slur history no longer matches the score.');track.events.push(event); }
    if(!!event.deleted!==(forward?before:after))throw Error('Slur history no longer matches the score.');
    event.deleted=forward?after:before;track.modified=doc.modified=true;
  }};
}
export function prepareSlurNoteEdits(doc,changes) {
  const byNote=new Map(changes.map(change=>[change.note,change])),records=[];
  for(const track of new Set(changes.map(change=>change.note.track))) for(const slur of slursForTrack(doc,track)) {
    const a=byNote.get(slur.start),b=byNote.get(slur.end);if(!a&&!b)continue;
    const tick=a?.tick??slur.start.on.tick,end=b?.tick??slur.end.on.tick,deleted=Boolean(a?.delete||b?.delete);
    if(!deleted&&tick>=end)throw Error('A slur endpoint cannot move past the other endpoint.');
    const data=slurData(end,a?.pitch??slur.start.on.data[1],slur.start.on.data[0]&15,b?.pitch??slur.end.on.data[1],slur.end.on.data[0]&15);
    records.push({track,event:slur.event,before:{tick:slur.event.tick,data:slur.event.data.slice(),deleted:false},after:{tick,data,deleted}});
  }
  if(!records.length)return null;
  const same=(event,state)=>event.tick===state.tick&&!!event.deleted===state.deleted&&String(event.data)===String(state.data);
  return {
    validate(forward){for(const item of records)if(!doc.tracks.includes(item.track)||!item.track.events.includes(item.event)||!same(item.event,forward?item.before:item.after))throw Error('Slur history no longer matches the score.');},
    apply(forward){for(const item of records){const target=forward?item.after:item.before;item.event.tick=target.tick;item.event.data=target.data.slice();item.event.deleted=target.deleted;item.track.modified=true;}doc.modified=true;},
  };
}

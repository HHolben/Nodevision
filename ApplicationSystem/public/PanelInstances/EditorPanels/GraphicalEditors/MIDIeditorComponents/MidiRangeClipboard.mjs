// Serialize an interval with its track relationships and prepare a collision-checked paste transaction.
import { liveRests, makeAuthoredRest, ticksForRest } from './MidiRests.mjs';
import { observeInsertedMidiNote } from './MidiIntervalIndex.mjs';
import { lyricsForTrack } from './MidiLyrics.mjs';
import { versesForTrack, verseLyricMarkerData } from './MidiVerses.mjs';
import { melismasForTrack, melismaMarkerData } from './MidiMelisma.mjs';
import { slursForTrack, slurData } from './MidiSlurs.mjs';

export const RANGE_PREFIX='Nodevision MIDI range v1\n';
const vlq=n=>{const out=[n&127];while((n=Math.floor(n/128)))out.unshift((n&127)|128);return out;};
function lyricData(text){const bytes=Array.from(new TextEncoder().encode(text));return [255,5,...vlq(bytes.length),...bytes];}
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;

export function copyMidiRange(doc,range,mode='notes',activeVerse=()=> '1') {
  if(!range || !integer(range.start,0,Number.MAX_SAFE_INTEGER) || !integer(range.end,range.start+1,Number.MAX_SAFE_INTEGER) || !range.tracks.length || range.tracks.some(track=>!doc.tracks.includes(track)))throw Error('Invalid musical range.');
  const base=Math.min(...range.tracks.map(track=>track.index)),length=range.end-range.start;
  const tracks=range.tracks.map(track=>{
    const notes=doc.notes.filter(n=>n.track===track&&!n.on.deleted&&!n.off.deleted&&n.on.tick<range.end&&n.off.tick>range.start);
    const rests=liveRests(doc,track).filter(r=>r.tick<range.end&&r.tick+r.ticks>range.start);
    if(notes.some(n=>n.on.tick<range.start||n.off.tick>range.end)||rests.some(r=>r.tick<range.start||r.tick+r.ticks>range.end))throw Error('The copied range crosses a note or rest boundary.');
    const extensions=melismasForTrack(track),verses=versesForTrack(track);
    const allLyrics=mode==='notes'?[]:lyricsForTrack(track).filter(l=>mode!=='active'||l.verseId===activeVerse(track));
    if(allLyrics.some(l=>l.tick<range.start&&extensions.get(l.event)?.end>range.start))throw Error('The copied range crosses a lyric extension.');
    const lyrics=allLyrics.filter(l=>l.tick>=range.start&&l.tick<range.end).map(lyric=>{
      const extension=extensions.get(lyric.event);if(extension&&extension.end>range.end)throw Error('The copied range crosses a lyric extension.');
      return {offset:lyric.tick-range.start,text:lyric.text,verse:lyric.verseId,verseName:verses.find(v=>v.id===lyric.verseId)?.name,melisma:extension?extension.end-lyric.tick:null};
    });
    const selected=new Set(notes),slurs=[];
    for(const slur of slursForTrack(doc,track)) {
      const a=selected.has(slur.start),b=selected.has(slur.end);if(a!==b)throw Error('The copied range crosses a slur endpoint.');
      if(a)slurs.push({start:slur.start.on.tick-range.start,startPitch:slur.start.on.data[1],startChannel:slur.start.on.data[0]&15,end:slur.end.on.tick-range.start,endPitch:slur.end.on.data[1],endChannel:slur.end.on.data[0]&15});
    }
    return {offset:track.index-base,notes:notes.map(n=>({offset:n.on.tick-range.start,duration:n.off.tick-n.on.tick,pitch:n.on.data[1],velocity:n.on.data[2],channel:n.on.data[0]&15})),rests:rests.map(r=>({offset:r.tick-range.start,duration:r.duration,channel:r.channel})),lyrics,slurs};
  });
  const text=RANGE_PREFIX+JSON.stringify({division:doc.division,length,tracks});if(text.length>2000000)throw Error('MIDI range is too large.');return text;
}

export function prepareMidiRangePaste(doc,activeTrack,tick,text,visible=()=>true,{validateOnly=false}={}) {
  if(typeof text!=='string'||!text.startsWith(RANGE_PREFIX)||text.length>2000000)throw Error('Invalid MIDI range clipboard data.');
  const payload=JSON.parse(text.slice(RANGE_PREFIX.length));
  if(!integer(payload.division,1,0x7fff)||!integer(payload.length,1,0x0fffffff)||!Array.isArray(payload.tracks)||!payload.tracks.length||payload.tracks.length>256||!integer(tick,0,0x0fffffff))throw Error('Invalid MIDI range clipboard data.');
  const scale=doc.division/payload.division,length=payload.length*scale,end=tick+length;
  if(!integer(length,1,0x0fffffff)||!integer(end,1,0x0fffffff))throw Error('The range does not fit the destination tick resolution.');
  const tracks=[],seen=new Set();let count=0;
  for(const item of payload.tracks) {
    if(!integer(item.offset,0,255)||seen.has(item.offset)||![item.notes,item.rests,item.lyrics,item.slurs].every(Array.isArray))throw Error('Invalid MIDI range track.');seen.add(item.offset);
    const track=doc.tracks[activeTrack.index+item.offset];if(!track||!track.endEvent||!visible(track))throw Error('Paste requires the corresponding visible destination tracks.');
    const paired=new Set(doc.notes.filter(note=>note.track===track&&!note.on.deleted&&!note.off.deleted).flatMap(note=>[note.on,note.off]));
    if(track.events.some(event=>!event.deleted&&[0x80,0x90].includes(event.data[0]&0xf0)&&!paired.has(event)))throw Error('Paste cannot safely use a track with unmatched MIDI notes.');
    if(doc.notes.some(n=>n.track===track&&!n.on.deleted&&!n.off.deleted&&n.on.tick<end&&n.off.tick>tick)||liveRests(doc,track).some(r=>r.tick<end&&r.tick+r.ticks>tick))throw Error('Paste destination contains musical events.');
    if(track.events.some(event=>!event.deleted&&event!==track.endEvent&&event.tick>track.endEvent.tick))throw Error('The destination track has events after its end marker.');
    const notes=item.notes.map(n=>({...n,offset:n.offset*scale,duration:n.duration*scale})),rests=item.rests.map(r=>({...r,offset:r.offset*scale,duration:typeof r.duration==='string' && /^t[1-9]\d*$/.test(r.duration) ? `t${Number(r.duration.slice(1))*scale}` : r.duration}));
    count+=notes.length+rests.length+item.lyrics.length+item.slurs.length;if(count>10000)throw Error('MIDI range contains too many events.');
    for(const n of notes)if(!integer(n.offset,0,length-1)||!integer(n.duration,1,length-n.offset)||!integer(n.pitch,0,127)||!integer(n.velocity,1,127)||!integer(n.channel,0,15))throw Error('Invalid copied note.');
    for(const [i,n] of notes.entries())if(notes.slice(i+1).some(other=>other.channel===n.channel&&other.pitch===n.pitch&&other.offset<n.offset+n.duration&&other.offset+other.duration>n.offset))throw Error('Copied notes overlap at the same pitch.');
    for(const [i,r] of rests.entries()) {const duration=ticksForRest(doc,r.duration);if(!integer(r.offset,0,length-1)||!integer(r.channel,0,15)||!integer(duration,1,length-r.offset)||notes.some(n=>n.offset<r.offset+duration&&n.offset+n.duration>r.offset)||rests.slice(i+1).some(other=>other.offset<r.offset+duration&&other.offset+ticksForRest(doc,other.duration)>r.offset))throw Error('Invalid copied rest.');}
    const verseDefs=versesForTrack(track),existing=new Set(lyricsForTrack(track).map(l=>`${l.verseId}:${l.tick}`)),lyricKeys=new Set();
    const lyrics=item.lyrics.map(l=>({...l,offset:l.offset*scale,melisma:l.melisma===null?null:l.melisma*scale}));
    for(const l of lyrics){const key=`${l.verse}:${tick+l.offset}`;if(!integer(l.offset,0,length-1)||typeof l.text!=='string'||l.text.length>8192||!verseDefs.some(v=>v.id===l.verse&&v.name===l.verseName)||l.melisma!==null&&!integer(l.melisma,1,length-l.offset)||existing.has(key)||lyricKeys.has(key))throw Error('Copied lyrics do not match the destination verses or collide with existing lyrics.');lyricKeys.add(key);}
    const slurs=item.slurs.map(s=>({...s,start:s.start*scale,end:s.end*scale}));
    for(const s of slurs)if(!integer(s.start,0,length-1)||!integer(s.end,s.start+1,length-1)||!notes.some(n=>n.offset===s.start&&n.pitch===s.startPitch&&n.channel===s.startChannel)||!notes.some(n=>n.offset===s.end&&n.pitch===s.endPitch&&n.channel===s.endChannel))throw Error('Invalid copied slur.');
    tracks.push({track,notes,rests,lyrics,slurs});
  }
  if(validateOnly)return true;
  const records=tracks.map(group=>{
    const {track}=group,added=[],newNotes=[],newRests=[];
    const make=(at,data)=>({id:doc.nextId++,tick:at,order:track.nextOrder++,data,deleted:true});
    for(const n of group.notes){const on=make(tick+n.offset,[0x90|n.channel,n.pitch,n.velocity]),off=make(tick+n.offset+n.duration,[0x80|n.channel,n.pitch,0]),note={id:on.id,track,on,off};newNotes.push(note);added.push(on,off);}
    for(const r of group.rests){const rest=makeAuthoredRest(doc,track,tick+r.offset,r.duration,r.channel);newRests.push(rest);added.push(rest.event);}
    for(const l of group.lyrics){if(l.verse!=='1')added.push(make(tick+l.offset,verseLyricMarkerData(l.verse)));added.push(make(tick+l.offset,lyricData(l.text)));if(l.melisma!==null)added.push(make(tick+l.offset,melismaMarkerData(tick+l.offset+l.melisma)));}
    for(const s of group.slurs)added.push(make(tick+s.start,slurData(tick+s.end,s.startPitch,s.startChannel,s.endPitch,s.endChannel)));
    const snapshot=event=>({tick:event.tick,order:event.order,data:Array.from(event.data),deleted:!!event.deleted});
    return {track,added,newNotes,newRests,beforeEnd:track.endEvent.tick,afterEnd:Math.max(track.endEvent.tick,end),original:new Map(track.events.map(event=>[event,snapshot(event)])),addedState:added.map(snapshot),installed:false};
  });
  return {kind:'rangePaste',track:activeTrack,apply(forward){
    for(const r of records){
      const changed=(event,snapshot)=>event.order!==snapshot.order||String(event.data)!==String(snapshot.data)||!!event.deleted!==snapshot.deleted||event!==r.track.endEvent&&event.tick!==snapshot.tick;
      if(!doc.tracks.includes(r.track)||r.track.endEvent.tick!==(forward?r.beforeEnd:r.afterEnd)||[...r.original].some(([event,snapshot])=>!r.track.events.includes(event)||changed(event,snapshot))||r.track.events.some(event=>!event.deleted&&!r.original.has(event)&&!r.added.includes(event))||r.installed&&r.added.some((event,i)=>!r.track.events.includes(event)||event.tick!==r.addedState[i].tick||event.order!==r.addedState[i].order||String(event.data)!==String(r.addedState[i].data)||!!event.deleted!==forward))throw Error('Range paste history no longer matches the score.');
    }
    for(const r of records){
      if(!r.installed){for(const note of r.newNotes){const on=note.on,off=note.off;observeInsertedMidiNote(doc,note);r.added[r.added.indexOf(on)]=note.on;r.added[r.added.indexOf(off)]=note.off;doc.notes.push(note);}r.track.events.push(...r.added);doc.rests.push(...r.newRests);r.installed=true;}
      for(const event of r.added)event.deleted=!forward;r.track.endEvent.tick=forward?r.afterEnd:r.beforeEnd;r.track.modified=true;
    }doc.modified=true;
  }};
}

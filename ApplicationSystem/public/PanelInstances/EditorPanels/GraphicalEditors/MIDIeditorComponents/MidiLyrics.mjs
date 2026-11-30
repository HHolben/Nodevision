// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiLyrics.mjs
// This module reads standard timed MIDI lyric events and prepares reversible UTF-8 lyric edits without modifying unrelated events.
import { lyricVerseAssociations } from './MidiVerses.mjs';
function payload(event) {
  const d=event?.data; if (!d || d[0]!==255 || d[1]!==5) return null;
  let i=2, length=0, count=0, byte;
  do { if (i>=d.length || ++count>4) return null; byte=d[i++]; length=length*128+(byte&127); } while (byte&128);
  return length===d.length-i ? Uint8Array.from(d.slice(i)) : null;
}
function vlq(value) {
  if (!Number.isSafeInteger(value) || value<0 || value>0x0fffffff) throw Error('Lyric is too long.');
  const out=[value&127]; while ((value=Math.floor(value/128))) out.unshift((value&127)|128); return out;
}
export function lyricText(event) {
  const bytes=payload(event); if (!bytes) return null;
  try { return new TextDecoder('utf-8',{fatal:true}).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); }
}
export function lyricsForTrack(track) {
  if (!track) return [];
  const associations = lyricVerseAssociations(track);
  return track.events.filter(event=>!event.deleted && payload(event)!==null).map(event=>({track,event,id:event.id,tick:event.tick,text:lyricText(event),verseId:associations.get(event)?.id || '1'})).sort((a,b)=>a.tick-b.tick || a.event.order-b.event.order);
}
export function prepareLyricChange(doc, track, event, tick, text) {
  if (!doc.tracks.includes(track) || !Number.isSafeInteger(tick) || tick<0 || !track.endEvent || tick>track.endEvent.tick) throw Error('Lyric position must be within the track.');
  if (event && (!track.events.includes(event) || event.deleted || payload(event)===null)) throw Error('Lyric is no longer editable.');
  if (text!==null && typeof text!=='string') throw Error('Invalid lyric text.');
  if (!event && text===null) return null;
  if (event && text!==null && tick===event.tick && text===lyricText(event)) return null;
  const bytes=text===null ? null : [...new TextEncoder().encode(text)];
  const data=bytes ? [255,5,...vlq(bytes.length),...bytes] : null;
  const target=event || {id:doc.nextId++,tick,order:track.nextOrder++,data,deleted:true};
  const before={tick:target.tick,data:target.data.slice(),deleted:!!target.deleted};
  const after={tick,data:data || target.data.slice(),deleted:text===null};
  const same=(a,b)=>a.tick===b.tick && a.deleted===b.deleted && a.data.length===b.data.length && a.data.every((v,i)=>v===b.data[i]);
  return {kind:'lyric',track,event:target,apply(forward) {
    if (!doc.tracks.includes(track)) throw Error('Lyric track is no longer available.');
    const expected=forward ? before : after, next=forward ? after : before;
    if (!same({tick:target.tick,data:target.data,deleted:!!target.deleted},expected)) throw Error('Lyric history no longer matches the document.');
    if (!track.events.includes(target)) track.events.push(target);
    target.tick=next.tick; target.data=next.data.slice(); target.deleted=next.deleted; track.modified=doc.modified=true;
  }};
}

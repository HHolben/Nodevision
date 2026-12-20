// Map score clicks to a lyric and a text caret without changing musical selection.
import { staffAtY } from './MidiMultiLayout.mjs';
import { visibleLyricVerses, LYRIC_ROW_HEIGHT } from './MidiLyricRendering.mjs';

function caretAtClick(textElement, clientX) {
  const text=textElement?.textContent || '', rect=textElement?.getBoundingClientRect();
  if (!text || !rect?.width) return text.length;
  const context=document.createElement('canvas').getContext('2d');
  if (!context) return Math.round(Math.max(0,Math.min(1,(clientX-rect.left)/rect.width))*text.length);
  context.font='14px Arial';
  const x=Math.max(0,Math.min(1,(clientX-rect.left)/rect.width))*context.measureText(text).width;
  let best=0, distance=Infinity;
  for (let i=0;i<=text.length;i++) {
    // Do not split a UTF-16 surrogate pair when setting the input selection.
    if (i>0 && i<text.length && /[\uD800-\uDBFF]/.test(text[i-1]) && /[\uDC00-\uDFFF]/.test(text[i])) continue;
    const delta=Math.abs(context.measureText(text.slice(0,i)).width-x);
    if (delta<distance) { distance=delta; best=i; }
  }
  return best;
}

export function lyricRowAtPoint(state, clientX, clientY) {
  const host=state.rendererDiv, layout=state.multitrackLayout;
  if (!host || !layout) return null;
  const rect=host.getBoundingClientRect(), x=clientX-rect.left, y=clientY-rect.top, wrapped=state.wrappedLayout;
  const system=wrapped ? wrapped.systems[wrapped.systemForY(y)] : layout;
  if (!system) return null;
  const zoom=wrapped?.zoom || 1, localY=(y-(system.top || 0))/zoom;
  const staff=staffAtY(system,localY);
  if (!staff) return null;
  const verses=visibleLyricVerses(staff.track,state.hiddenLyricTracks);
  const row=Math.round((localY-staff.top-(staff.lyricY ?? 130))/LYRIC_ROW_HEIGHT);
  if (row<0 || row>=verses.length || Math.abs(localY-staff.top-(staff.lyricY ?? 130)-row*LYRIC_ROW_HEIGHT)>10) return null;
  const axisTick=wrapped ? Math.max(system.start,Math.min(system.end,system.tickForX(x/zoom))) : system.tickForX(x/zoom), order=state.midiDocument.noteOrder;
  const rank=order.insertionRank({track:staff.track,id:-1,on:{tick:axisTick,order:-Infinity}}), start=Math.max(0,rank-1);
  const notes=order.range(staff.track,start,Math.min(2,order.count(staff.track)-start)).filter(note=>!wrapped || note.on.tick>=system.start && note.on.tick<system.end);
  if (!notes.length) return null;
  const nearest=notes.reduce((best,note)=>Math.abs(note.on.tick-axisTick)<Math.abs(best.on.tick-axisTick)?note:best);
  return {track:staff.track,tick:nearest.on.tick,verse:verses[row].id,caret:0};
}

export function installMidiLyricPointer(state, actions) {
  const host=state.rendererDiv, down=host.onpointerdown, move=host.onpointermove, up=host.onpointerup, cancel=host.onpointercancel;
  host.onpointerdown=event=>{
    if (state.midiMouseTool!=='midi-lyrics') return down?.(event);
    if (!actions.midiCommandsActive() || event.button>0) return;
    if (event.target.closest?.('[data-midi-lyric-editor], [data-midi-lyric-extension]')) return;
    let group=event.target.closest?.('[data-midi-lyric-id]');
    // SVG text only receives pointer events on painted pixels; include spaces and
    // the gaps between glyphs when looking for a caret position.
    if (!group) group=[...host.querySelectorAll('[data-midi-lyric-id]')].find(item=>{
      const rect=item.querySelector('text')?.getBoundingClientRect();
      return rect && event.clientX>=rect.left && event.clientX<=rect.right && event.clientY>=rect.top && event.clientY<=rect.bottom;
    });
    let target;
    if (group && host.contains(group)) {
      const track=state.midiDocument.tracks[Number(group.dataset.midiLyricTrack)];
      target={track,tick:Number(group.dataset.midiLyricTick),verse:group.dataset.midiLyricVerse,caret:caretAtClick(group.querySelector('text'),event.clientX)};
    } else target=lyricRowAtPoint(state,event.clientX,event.clientY);
    if (!target?.track) return;
    event.preventDefault();
    state.midiLyricEditor?.openAt(target.track,target.tick,target.verse,target.caret);
  };
  host.onpointermove=event=>state.midiMouseTool==='midi-lyrics' ? undefined : move?.(event);
  host.onpointerup=event=>state.midiMouseTool==='midi-lyrics' ? undefined : up?.(event);
  host.onpointercancel=event=>state.midiMouseTool==='midi-lyrics' ? undefined : cancel?.(event);
}

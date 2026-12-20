// A range is a canonical tick interval and a set of tracks, independent of mounted note glyphs.
import { createMeasureBoundary, staffAtY } from './MidiMultiLayout.mjs';
import { liveRests } from './MidiRests.mjs';
import { moveMidiRange } from './MidiRangeMove.mjs';

function point(state,event) {
  const host=state.rendererDiv,rect=host.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top,wrapped=state.wrappedLayout,layout=state.multitrackLayout;
  if(!layout)return null;
  if(wrapped){const row=wrapped.systemForY(y),system=wrapped.systems[row],staff=wrapped.staffAtY(y);if(!system||!staff)return null;return {tick:Math.max(system.start,Math.min(system.end,system.tickForX(x/wrapped.zoom))),staff};}
  const staff=staffAtY(layout,y);return staff?{tick:Math.max(0,Math.min(layout.timelineEnd,layout.tickForX(x))),staff}:null;
}
export function drawMidiRange(state,preview=null) {
  const host=state.rendererDiv,range=state.midiRange,layout=state.multitrackLayout;if(!host)return;
  host.querySelectorAll?.('[data-midi-range-overlay]').forEach(el=>el.remove());if(!range||!layout)return;
  const systems=state.wrappedLayout?.systems || [{...layout,start:0,end:layout.timelineEnd,top:0}],zoom=state.wrappedLayout?.zoom || 1;
  for(const item of [range,preview].filter(Boolean))for(const system of systems){if(state.wrappedRange&&(system.index<state.wrappedRange.first||system.index>state.wrappedRange.end))continue;const start=Math.max(item.start,system.start),end=Math.min(item.end,system.end);if(end<=start)continue;
    for(const staff of system.staves){if(!item.tracks.includes(staff.track))continue;
      const left=system.xForTick(start)*zoom,right=system.xForTick(end)*zoom,box=document.createElement('div');box.dataset.midiRangeOverlay='';
      const color=item===preview?(item.invalid?'rgba(210,50,45,.32)':'rgba(40,170,90,.28)'):'rgba(44,130,220,.18)';
      box.style.cssText=`position:absolute;pointer-events:none;z-index:4;box-sizing:border-box;background:${color};border:1px solid rgba(35,105,190,.8);left:${left}px;top:${system.top+staff.top*zoom}px;width:${Math.max(1,right-left)}px;height:${staff.height*zoom}px;`;
      host.append(box);
    }
  }
}
export function installMidiRangePointer(state,actions) {
  const host=state.rendererDiv,down=host.onpointerdown,move=host.onpointermove,up=host.onpointerup,cancel=host.onpointercancel;let gesture=null;
  const update=event=>{
    const current=point(state,event);if(!current||!gesture)return;
    const doc=state.midiDocument,boundary=createMeasureBoundary(doc),moved=Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)>4;
    if(gesture.move) {
      if(!moved){gesture.preview=null;drawMidiRange(state);return;}
      const unit=event.shiftKey ? 1 : Math.max(1,Math.round(doc.division/4)),delta=Math.round((current.tick-gesture.origin.tick)/unit)*unit,trackDelta=current.staff.track.index-gesture.origin.staff.track.index;
      const tracks=gesture.range.tracks.map(track=>doc.tracks[track.index+trackDelta]),start=gesture.range.start+delta,end=gesture.range.end+delta;
      const invalid=start<0||tracks.some(track=>!track||!state.trackVisibility.isVisible(track))||start<gesture.range.end&&end>gesture.range.start&&tracks.some(track=>gesture.range.tracks.includes(track))||tracks.some(track=>doc.notes.some(n=>n.track===track&&!n.on.deleted&&!n.off.deleted&&n.on.tick<end&&n.off.tick>start)||liveRests(doc,track).some(r=>r.tick<end&&r.tick+r.ticks>start));
      gesture.preview={start,end,tracks:tracks.filter(Boolean),invalid};drawMidiRange(state,gesture.preview);return;
    }
    let start,end;
    if(!moved){start=boundary(gesture.origin.tick);end=boundary(start,true);}
    else {const unit=event.shiftKey ? 1 : Math.max(1,Math.round(doc.division/4)),a=Math.round(gesture.origin.tick/unit)*unit,b=Math.round(current.tick/unit)*unit;start=Math.min(a,b);end=Math.max(a,b);if(end===start)end=start+unit;}
    const staves=state.multitrackLayout.staves,a=staves.findIndex(s=>s.track===gesture.origin.staff.track),b=staves.findIndex(s=>s.track===current.staff.track);
    if(a<0||b<0)return;
    state.midiRange={start,end,tracks:staves.slice(Math.min(a,b),Math.max(a,b)+1).map(s=>s.track)};state.midiRangePasteAtCursor=false;drawMidiRange(state);
  };
  host.onpointerdown=event=>{
    if(state.midiMouseTool!=='midi-range')return down?.(event);
    if(!actions.midiCommandsActive()||event.button>0)return;
    const origin=point(state,event);if(!origin)return;
    state.midiRangePasteAtCursor=false;
    actions.clearNoteSelection();actions.refreshNoteHighlights();actions.syncMIDIToolbarState();state.midiRoot.focus({preventScroll:true});
    const range=state.midiRange,within=range&&origin.tick>=range.start&&origin.tick<range.end&&range.tracks.includes(origin.staff.track);
    gesture={origin,x:event.clientX,y:event.clientY,move:Boolean(within),range};try{host.setPointerCapture?.(event.pointerId);}catch{}update(event);
  };
  host.onpointermove=event=>{if(gesture)return update(event);return move?.(event);};
  host.onpointerup=event=>{if(!gesture)return up?.(event);update(event);const current=gesture;gesture=null;
    if(current.move&&current.preview){if(current.preview.invalid){drawMidiRange(state);actions.reportMidiEditError(Error('The range destination contains musical events or is unavailable.'));return;}moveMidiRange(state,actions,current.preview);drawMidiRange(state);return;}
    if(state.statusDiv && state.midiRange)state.statusDiv.textContent=`Selected ticks ${state.midiRange.start}–${state.midiRange.end} across ${state.midiRange.tracks.length} track(s).`;};
  host.onpointercancel=event=>{if(!gesture)return cancel?.(event);gesture=null;state.midiRange=null;drawMidiRange(state);};
  drawMidiRange(state);
}

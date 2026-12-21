// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiWrittenRenderer.mjs
// This module renders derived note segments and simple chords on the shared MIDI timeline while retaining source-note hit targets.
import { writtenGroups } from './MidiWrittenNotes.mjs';
import { vexBoundingBoxToObject } from './MidiEditorHelpers.mjs';
import { createMeasureBoundary } from './MidiMultiLayout.mjs';
import { createAccidentalPlanner } from './MidiKeySignatures.mjs';
import { tagScoreNotehead } from './MidiScoreColors.mjs';
import { drawMidiSlurs } from './MidiSlurRendering.mjs';
import { attachMidiTuplet } from './MidiTuplet.mjs';
function chordNote(vf, group, clef, spelling) {
  const keys = spelling.map(item => item.key);
  const vex = new vf.StaveNote({ clef, keys, duration:group[0].duration.replace('d',''), autoStem:true });
  if (group[0].duration.endsWith('d')) vf.Dot.buildAndAttach([vex], { all:true });
  spelling.forEach((item,index) => { if (item.accidental) vex.addModifier(new vf.Accidental(item.accidental),index); });
  return vex;
}
export function renderWrittenNotes({ doc, staff, state, layout, stave, ctx, vf, makeVexNote, notationDuration }) {
  const firstTick=layout.tickForX(layout.renderLeft), lastTick=layout.tickForX(layout.renderRight);
  const measureStart = createMeasureBoundary(doc)(firstTick), candidates = doc.noteIndex?.queryTrack?.(staff.track, measureStart - 0.001, lastTick + 0.001) || doc.notes;
  const notes=candidates.filter(note=>note.track===staff.track && !note.on.deleted && !note.off.deleted && note.on.tick<=lastTick && note.off.tick>=measureStart);
  const groups=writtenGroups(doc,notes,{start:measureStart,end:lastTick}), drawn=new Map(), anchors=new Map(), indices=new Set(), accidental=createAccidentalPlanner(doc);
  for (const group of groups) {
    const tick=group[0].tick;
    const spelling=group.map(item=>accidental(item.note.on.data[1],tick));
    if (layout.publication ? tick < firstTick || tick >= lastTick : tick > lastTick || group[0].end < firstTick) continue;
    const note=group[0].note, index=doc.noteOrder.rank(note);
    const entry=staff.track===state.scoreTrack ? state.currentNotesData[index] : {note,midi:note.on.data[1],duration:notationDuration(note)};
    const vex=group.length > 1 ? chordNote(vf,group,staff.clef,spelling) : makeVexNote({...entry,duration:group[0].duration,spelling:spelling[0].key,accidental:spelling[0].accidental},index,staff.clef);
    vex.setStave(stave); vex.addToModifierContext(new vf.ModifierContext());
    const tuplet=attachMidiTuplet(vf,vex,group[0].tuplet);
    const tickContext=new vf.TickContext().addTickable(vex).preFormat().setX(0);
    tickContext.setX(layout.xForTick(tick)-vex.getAbsoluteX()); vex.setContext(ctx).drawWithStyle();tuplet?.setContext(ctx).draw();
    for (let key=0; key<group.length; key++) {
      const segment=group[key], source=segment.note, previous=drawn.get(source);
      tagScoreNotehead(vex,key,source.on.data[1]);
      if(segment.tick===source.on.tick)anchors.set(source,vex);
      if (previous && segment.tieBefore) new vf.StaveTie({firstNote:previous.vex,lastNote:vex,firstIndexes:[previous.key],lastIndexes:[key]}).setContext(ctx).draw();
      else if (layout.publication && segment.tieBefore) new vf.StaveTie({firstNote:null,lastNote:vex,firstIndexes:[key],lastIndexes:[key]}).setContext(ctx).draw();
      if (layout.publication && segment.tieAfter && segment.end >= lastTick) new vf.StaveTie({firstNote:vex,lastNote:null,firstIndexes:[key],lastIndexes:[key]}).setContext(ctx).draw();
      drawn.set(source,{vex,key});
      const rank=doc.noteOrder.rank(source), head=vex.noteHeads?.[key], y=head?.getY?.(), x=head?.getAbsoluteX?.(), width=head?.getWidth?.();
      const box=Number.isFinite(x) && Number.isFinite(y) ? {x,y:y-6,w:width||12,h:12} : vexBoundingBoxToObject(vex.getBoundingBox?.());
      if (!box) continue;
      state.renderedAllHitBoxes?.push({ id: source.id, box: { ...box, y:box.y + staff.top } });
      const visual=group.length>1 && head ? head : vex;
      const element=visual?.getSVGElement?.(); element?.setAttribute('data-midi-note-id',String(source.id)); element?.setAttribute('data-midi-note-tick',String(source.on.tick)); element?.setAttribute('data-midi-note-track',String(staff.track.index));
      if (staff.track!==state.scoreTrack) {
        state.renderedOtherVisuals?.push({ id: source.id, visual });
        continue;
      }
      state.renderedNoteHitBoxes.push({index:rank,box});
      (state.renderedNoteVisuals[rank] ||= []).push(visual);
      state.renderedNotes[rank]=visual;
      state.renderedNoteXs[rank]=layout.xForTick(tick); state.renderedNoteBoxes[rank]=box; indices.add(rank);
    }
  }
  drawMidiSlurs(doc,staff.track,stave,ctx,vf,anchors,firstTick,lastTick);
  return [...indices];
}

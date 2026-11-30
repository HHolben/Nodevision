// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiWrittenRenderer.mjs
// This module renders derived note segments and simple chords on the shared MIDI timeline while retaining source-note hit targets.
import { writtenGroups } from './MidiWrittenNotes.mjs';
import { midiToVexKey, vexBoundingBoxToObject } from './MidiEditorHelpers.mjs';
function chordNote(vf, group, clef) {
  const keys = group.map(item => midiToVexKey(item.note.on.data[1]));
  const vex = new vf.StaveNote({ clef, keys, duration:group[0].duration.replace('d',''), autoStem:true });
  if (group[0].duration.endsWith('d')) vf.Dot.buildAndAttach([vex], { all:true });
  keys.forEach((key,index) => { if (key.includes('#')) vex.addModifier(new vf.Accidental('#'),index); });
  return vex;
}
export function renderWrittenNotes({ doc, staff, state, layout, stave, ctx, vf, makeVexNote, notationDuration }) {
  const firstTick=layout.tickForX(layout.renderLeft), lastTick=layout.tickForX(layout.renderRight);
  const notes=doc.notes.filter(note=>note.track===staff.track && !note.on.deleted && !note.off.deleted && note.on.tick<=lastTick && note.off.tick>=firstTick);
  const groups=writtenGroups(doc,notes), drawn=new Map(), indices=new Set();
  for (const group of groups) {
    const tick=group[0].tick;
    if (layout.publication ? tick < firstTick || tick >= lastTick : tick > lastTick || group[0].end < firstTick) continue;
    const note=group[0].note, index=doc.noteOrder.rank(note);
    const entry=staff.track===state.scoreTrack ? state.currentNotesData[index] : {note,midi:note.on.data[1],duration:notationDuration(note)};
    const vex=group.length > 1 ? chordNote(vf,group,staff.clef) : makeVexNote({...entry,duration:group[0].duration},index,staff.clef);
    vex.setStave(stave); vex.addToModifierContext(new vf.ModifierContext());
    const tickContext=new vf.TickContext().addTickable(vex).preFormat().setX(0);
    tickContext.setX(layout.xForTick(tick)-vex.getAbsoluteX()); vex.setContext(ctx).drawWithStyle();
    for (let key=0; key<group.length; key++) {
      const segment=group[key], source=segment.note, previous=drawn.get(source);
      if (previous && segment.tieBefore) new vf.StaveTie({firstNote:previous.vex,lastNote:vex,firstIndexes:[previous.key],lastIndexes:[key]}).setContext(ctx).draw();
      else if (layout.publication && segment.tieBefore) new vf.StaveTie({firstNote:null,lastNote:vex,firstIndexes:[key],lastIndexes:[key]}).setContext(ctx).draw();
      if (layout.publication && segment.tieAfter && segment.end >= lastTick) new vf.StaveTie({firstNote:vex,lastNote:null,firstIndexes:[key],lastIndexes:[key]}).setContext(ctx).draw();
      drawn.set(source,{vex,key});
      const rank=doc.noteOrder.rank(source), head=vex.noteHeads?.[key], y=head?.getY?.(), x=head?.getAbsoluteX?.(), width=head?.getWidth?.();
      const box=Number.isFinite(x) && Number.isFinite(y) ? {x,y:y-6,w:width||12,h:12} : vexBoundingBoxToObject(vex.getBoundingBox?.());
      if (!box) continue;
      state.renderedAllHitBoxes?.push({ id: source.id, box: { ...box, y:box.y + staff.top } });
      if (staff.track!==state.scoreTrack) {
        state.renderedOtherVisuals?.push({ id: source.id, visual: group.length > 1 ? head : vex });
        continue;
      }
      state.renderedNoteHitBoxes.push({index:rank,box});
      const visual=group.length>1 && head ? head : vex;
      (state.renderedNoteVisuals[rank] ||= []).push(visual);
      state.renderedNotes[rank]=visual;
      state.renderedNoteXs[rank]=layout.xForTick(tick); state.renderedNoteBoxes[rank]=box; indices.add(rank);
    }
  }
  return [...indices];
}

// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMultiRenderer.mjs
// This module renders visible MIDI tracks as independent VexFlow staves on a shared musical tick axis. It preserves active-track note geometry for the existing score interaction and history controllers.
import { VexFlow as VF } from '/lib/vexflow/build/esm/entry/vexflow.js';
import { renderLyrics } from './MidiLyricRendering.mjs';
import { renderWrittenNotes } from './MidiWrittenRenderer.mjs';
import { silenceSegments } from './MidiRhythm.mjs';
import { createMultiLayout, measureMarks, MULTI_TOP } from './MidiMultiLayout.mjs';
import { vexBoundingBoxToObject } from './MidiEditorHelpers.mjs';
import { inferredRest } from './MidiInferredRests.mjs';
import { midiKeyChanges, keyAtTick } from './MidiKeySignatures.mjs';
import { midiTupletForTicks, attachMidiTuplet } from './MidiTuplet.mjs';

// The existing renderer remains authoritative for note spelling and duration inference.
export function renderMultiScore(state, makeVexNote, notationDuration, vf = VF, makeRest = null, written = false, system = null) {
  const doc = state.midiDocument, layout = system || createMultiLayout(doc, state.trackVisibility, state.scoreTrack, state.scoreWidth, state.hiddenLyricTracks, state.midiMouseTool==='midi-range');
  const viewportWidth = state.editorAreaDiv?.clientWidth || state.scoreWidth;
  const viewportLeft = state.editorAreaDiv?.scrollLeft || 0;
  if (!system) {
    layout.renderLeft = Math.max(0, viewportLeft - viewportWidth);
    layout.renderRight = Math.min(layout.width, viewportLeft + viewportWidth * 2);
  }
  state.multitrackLayout = layout; state.scoreWidth = layout.width; state.scoreStaveWidth = layout.width - 30;
  state.scoreLayout = { systems: [{ start: 0, end: state.currentNotesData.length }], height: layout.height };
  state.rendererDiv.style.width = `${layout.width}px`; state.rendererDiv.style.height = `${layout.height}px`;
  const marks = measureMarks(doc, Math.min(layout.timelineEnd, layout.tickForX(layout.renderRight)), layout.tickForX(layout.renderLeft));
  for (const staff of layout.staves) {
    const host = document.createElement('div'); host.dataset.midiStaffTrack = String(staff.track.index);
    host.style.cssText = `position:absolute;left:0;top:${staff.top}px;`;
    state.rendererDiv.appendChild(host);
    const renderer = new vf.Renderer(host, vf.Renderer.Backends.SVG); renderer.resize(layout.width, staff.height - 10);
    const ctx = renderer.getContext(); ctx.setFont('Arial', 10);
    const stave = new vf.Stave(10, MULTI_TOP, layout.width - 30);
    stave.addClef(staff.clef);
    const key = system?.key || keyAtTick(midiKeyChanges(doc), 0);
    if (key.sf) stave.addKeySignature(key.name);
    stave.setContext(ctx).draw();
    ctx.fillText(staff.label, 12, 18);
    if (staff.track === state.scoreTrack) { ctx.setFillStyle('#1769aa'); ctx.fillText('▶', 2, 18); ctx.setFillStyle('#000'); }
    staff.staffTop = stave.getYForLine(0); staff.staffBottom = stave.getYForLine(4);
    for (const mark of marks) {
      const x = layout.xForTick(mark.tick);
      if (mark.tick) { ctx.beginPath(); ctx.moveTo(x - 12, staff.staffTop); ctx.lineTo(x - 12, staff.staffBottom); ctx.stroke(); }
      if (mark.signature) ctx.fillText(mark.signature, x - 32, staff.staffTop - 6);
      if (staff === layout.staves[0]) ctx.fillText(String(mark.number), x, staff.staffTop - 18);
    }
    for (const rest of makeRest ? silenceSegments(doc, staff.track, layout.tickForX(layout.renderLeft), Math.min(layout.timelineEnd, layout.tickForX(layout.renderRight))) : []) {
      const irregular=rest.duration?.startsWith('t') ? midiTupletForTicks(doc.division,rest.rest.ticks) : null;
      const vex = makeRest({ rest: true, duration: irregular?.duration || rest.duration }, -1, staff.clef);
      vex.setStave(stave); vex.addToModifierContext(new vf.ModifierContext());
      const tuplet=attachMidiTuplet(vf,vex,irregular);
      const tickContext = new vf.TickContext().addTickable(vex).preFormat().setX(0);
      tickContext.setX(layout.xForTick(rest.displayTick ?? rest.tick) - vex.getAbsoluteX()); vex.setContext(ctx).drawWithStyle();tuplet?.setContext(ctx).draw();
      {
        const identity=rest.rest || inferredRest(doc,staff.track,rest);
        const element=vex.getSVGElement?.();
        element?.setAttribute('data-midi-rest-id',String(identity.id));
        element?.setAttribute('data-midi-rest-tick',String(identity.tick));
        element?.setAttribute('data-midi-rest-track',String(staff.track.index));
        element?.setAttribute('data-midi-rest-duration',identity.duration);
        const box = vexBoundingBoxToObject(vex.getBoundingBox?.()) || {x:layout.xForTick(rest.tick)-6,y:(staff.staffTop+staff.staffBottom)/2-8,w:14,h:16};
        state.renderedAllHitBoxes?.push({id:identity.id,box:{...box,y:box.y+staff.top}});
        if (staff.track === state.scoreTrack) state.renderedRestHitBoxes?.push({rest:identity,box,visual:vex});
        else state.renderedOtherVisuals?.push({id:identity.id,visual:vex});
      }
    }
    let indices;
    if (written) indices = renderWrittenNotes({ doc, staff, state, layout, stave, ctx, vf, makeVexNote, notationDuration });
    else {
    const rankAt = (tick, order, id) => doc.noteOrder.insertionRank({ track: staff.track, id, on: { tick, order } });
    const first = rankAt(layout.tickForX(layout.renderLeft), -Infinity, -1);
    const end = rankAt(layout.tickForX(layout.renderRight), Infinity, Infinity);
    const notes = doc.noteOrder.range(staff.track, first, end - first); indices = [];
    for (let offset = 0; offset < notes.length; offset++) {
      const index = first + offset, note = notes[offset];
      const entry = staff.track === state.scoreTrack ? state.currentNotesData[index] : { note, midi: note.on.data[1], duration: notationDuration(note) };
      const vex = makeVexNote(entry, index, staff.clef); vex.setStave(stave); vex.addToModifierContext(new vf.ModifierContext());
      const tickContext = new vf.TickContext().addTickable(vex).preFormat().setX(0);
      tickContext.setX(layout.xForTick(note.on.tick) - vex.getAbsoluteX());
      vex.setContext(ctx).drawWithStyle();
      if (staff.track === state.scoreTrack) {
        const box = vexBoundingBoxToObject(vex.getBoundingBox?.());
        state.renderedNotes[index] = vex; state.renderedNoteXs[index] = layout.xForTick(note.on.tick); state.renderedNoteBoxes[index] = box; indices.push(index);
      }
    }
    }
    staff.lyricY = staff.staffBottom + staff.lyricOffset;
    if (!state.hiddenLyricTracks?.has(staff.track)) renderLyrics(ctx,staff.track,layout,staff.lyricY,state.hiddenLyricTracks);
    if (staff.track === state.scoreTrack) {
      state.activeStave = stave; state.mountedSystems.set(0, { host, indices, staffTop: staff.staffTop, staffBottom: staff.staffBottom });
    }
  }
  return layout;
}

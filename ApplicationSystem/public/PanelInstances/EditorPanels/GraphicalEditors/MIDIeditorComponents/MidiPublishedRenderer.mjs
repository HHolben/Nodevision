// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPublishedRenderer.mjs
// This file draws read-only publication systems using the editor's written-note, rest, clef and lyric rendering primitives.
import { VexFlow as VF } from '/lib/vexflow/build/esm/entry/vexflow.js';
import { createPublishedLayout } from './MidiPublishedLayout.mjs';
import { MULTI_TOP, measureMarks } from './MidiMultiLayout.mjs';
import { renderWrittenNotes } from './MidiWrittenRenderer.mjs';
import { renderLyrics } from './MidiLyricRendering.mjs';
import { silenceSegments, interpretDuration } from './MidiRhythm.mjs';
import { midiToVexKey } from './MidiEditorHelpers.mjs';
import { staffPositionToMidi } from './MidiClefs.mjs';
import { systemForTick } from './MidiSystemNavigation.mjs';
import { midiTupletForTicks, attachMidiTuplet } from './MidiTuplet.mjs';

function makeNote(entry, index, clef) {
  const duration = String(entry.duration || 'q');
  const key = entry.spelling || midiToVexKey(entry.rest ? staffPositionToMidi(clef, 4) : entry.midi);
  const note = new VF.StaveNote({ clef, keys: [key], autoStem: true, duration: duration.replace('d', '') + (entry.rest ? 'r' : '') });
  if (duration.endsWith('d')) VF.Dot.buildAndAttach([note], { all: true });
  if (!entry.rest && entry.accidental) note.addModifier(new VF.Accidental(entry.accidental), 0);
  else if (!entry.rest && !entry.spelling && key.includes('#')) note.addModifier(new VF.Accidental('#'), 0);
  return note;
}

// Rendering is transactional at the host level: a failed render leaves its previous content intact.
export function renderPublishedScore(host, doc, visibility, width, hiddenLyrics = null, range = null) {
  const layout = createPublishedLayout(doc, visibility, width, hiddenLyrics);
  const allSystems=layout.systems;
  let rangeStart = range?.start ?? 0;
  if (range && Number.isFinite(range.anchorTick)) {
    const index = systemForTick(allSystems, range.anchorTick);
    if (index >= 0) rangeStart = Math.floor(index / (range.end - range.start)) * (range.end - range.start);
  }
  const systems=range ? allSystems.slice(rangeStart,rangeStart + range.end - range.start) : allSystems;
  const fragment = host.ownerDocument.createDocumentFragment();
  if (!layout.systems.length) {
    const empty = host.ownerDocument.createElement('p'); empty.textContent = 'No visible musical tracks.'; fragment.append(empty);
  }
  for (const system of systems) {
    const section = host.ownerDocument.createElement('div'); section.className = 'nv-published-score-system';
    section.style.cssText = `position:relative;width:${system.width}px;height:${system.height}px;break-inside:avoid`;
    const state = { scoreTrack: null, renderedNoteHitBoxes: [], renderedNoteVisuals: [], renderedNotes: [], renderedNoteXs: [], renderedNoteBoxes: [] };
    for (const staff of system.staves) {
      const canvas = host.ownerDocument.createElement('div'); canvas.style.cssText = `position:absolute;left:0;top:${staff.top}px`; section.append(canvas);
      const renderer = new VF.Renderer(canvas, VF.Renderer.Backends.SVG); renderer.resize(system.width, staff.height - 10);
      const ctx = renderer.getContext(); ctx.setFont('Arial', 10);
      const stave = new VF.Stave(10, MULTI_TOP, system.width - 30); stave.addClef(staff.clef);
      if (system.key.sf) stave.addKeySignature(system.key.name);
      stave.setContext(ctx).draw();
      ctx.fillText(staff.label, 12, 18);
      if (staff === system.staves[0]) for (const measure of system.measures) ctx.fillText(String(measure.number), system.xForTick(measure.start), stave.getYForLine(0) - 18);
      for (const mark of measureMarks(doc, system.end, system.start)) {
        const x = system.xForTick(mark.tick);
        if (mark.tick > system.start) { ctx.beginPath(); ctx.moveTo(x - 12, stave.getYForLine(0)); ctx.lineTo(x - 12, stave.getYForLine(4)); ctx.stroke(); }
        if (mark.signature) ctx.fillText(mark.signature, x - 32, stave.getYForLine(0) - 6);
      }
      for (const rest of silenceSegments(doc, staff.track, system.start, system.end)) {
        const irregular=rest.duration?.startsWith('t') ? midiTupletForTicks(doc.division,rest.rest.ticks) : null;
        const note = makeNote({ rest: true, duration: irregular?.duration || rest.duration }, -1, staff.clef);
        note.setStave(stave); note.addToModifierContext(new VF.ModifierContext());
        const tuplet=attachMidiTuplet(VF,note,irregular);
        new VF.TickContext().addTickable(note).preFormat().setX(system.xForTick(rest.displayTick ?? rest.tick) - note.getAbsoluteX());
        note.setContext(ctx).drawWithStyle();tuplet?.setContext(ctx).draw();
      }
      const notationDuration = note => interpretDuration(note.off.tick - note.on.tick, doc.division);
      renderWrittenNotes({ doc, staff, state, layout: system, stave, ctx, vf: VF, makeVexNote: makeNote, notationDuration });
      if (!hiddenLyrics?.has(staff.track)) renderLyrics(ctx, staff.track, system, stave.getYForLine(4) + staff.lyricOffset, hiddenLyrics);
    }
    fragment.append(section);
  }
  host.replaceChildren(fragment);
  return range ? {...layout,systems,totalSystems:allSystems.length,allSystems,rangeStart} : layout;
}

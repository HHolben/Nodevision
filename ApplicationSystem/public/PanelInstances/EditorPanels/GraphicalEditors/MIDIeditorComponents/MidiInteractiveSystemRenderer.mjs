// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiInteractiveSystemRenderer.mjs
// This module mounts visible shared multitrack systems for an interactive MIDI score and translates note and rest geometry into the owning editor's coordinates. It releases offscreen SVG elements while retaining the complete canonical document.
import { VexFlow as VF } from '/lib/vexflow/build/esm/entry/vexflow.js';
import { renderMultiScore } from './MidiMultiRenderer.mjs';
import { visibleInteractiveSystems } from './MidiInteractiveSystems.mjs';
import { applyMidiScoreColors } from './MidiScoreColors.mjs';
import { drawMidiRange } from './MidiRangePointer.mjs';

export function renderInteractiveSystems(state, actions, viewport = null) {
  const layout = state.wrappedLayout, area = state.editorAreaDiv;
  if (!layout || !area || !state.rendererDiv) return;
  const top = Math.max(0, (viewport?.scrollTop ?? area.scrollTop) - (viewport?.rendererTop ?? state.rendererDiv.offsetTop));
  const range = visibleInteractiveSystems(layout, top, viewport?.height ?? area.clientHeight);
  state.lastViewportHeight = viewport?.height ?? area.clientHeight;
  if (state.wrappedRange?.first === range.first && state.wrappedRange?.end === range.end) return;
  if (state.midiLyricEditor && !state.midiLyricEditor.finish(false)) return;
  state.wrappedRange = range; state.rendererDiv.innerHTML = ''; state.cursorElement = null;
  state.renderedNotes = []; state.renderedNoteXs = []; state.renderedNoteBoxes = []; state.renderedNoteHitBoxes = [];
  state.renderedRestHitBoxes = []; state.renderedNoteVisuals = []; state.renderedOtherVisuals = []; state.renderedAllHitBoxes = []; state.mountedSystems = new Map();
  for (let index = range.first; index <= range.end; index++) {
    const system = layout.systems[index], host = document.createElement('div');
    host.dataset.midiSystem = String(index); host.dataset.midiSystemStart = String(system.start); host.dataset.midiSystemEnd = String(system.end);
    host.style.cssText = `position:absolute;left:0;top:${system.top}px;transform:scale(${layout.zoom});transform-origin:top left;`;
    state.rendererDiv.appendChild(host);
    const local = Object.create(state); local.rendererDiv = host; local.mountedSystems = new Map();
    const noteStart = state.renderedNoteHitBoxes.length, restStart = state.renderedRestHitBoxes.length, allStart = state.renderedAllHitBoxes.length;
    renderMultiScore(local, actions.makeVexNote, actions.notationDuration, VF, actions.makeVexNote, true, system);
    const mounted = local.mountedSystems.get(0), staff = system.staves.find(item => item.track === state.scoreTrack);
    if (!mounted || !staff) continue;
    const offset = system.top + staff.top * layout.zoom;
    const scaled = (box, y) => ({ x: box.x * layout.zoom, y: box.y * layout.zoom + y, w: box.w * layout.zoom, h: box.h * layout.zoom });
    for (const item of state.renderedNoteHitBoxes.slice(noteStart)) item.box = scaled(item.box, offset);
    for (const item of state.renderedRestHitBoxes.slice(restStart)) item.box = scaled(item.box, offset);
    for (const item of state.renderedAllHitBoxes.slice(allStart)) item.box = scaled(item.box, system.top);
    for (const noteIndex of mounted.indices) {
      const box = state.renderedNoteBoxes[noteIndex]; if (box) state.renderedNoteBoxes[noteIndex] = scaled(box, offset);
      if (Number.isFinite(state.renderedNoteXs[noteIndex])) state.renderedNoteXs[noteIndex] *= layout.zoom;
    }
    state.mountedSystems.set(index, { ...mounted, host, system, staff });
  }
  applyMidiScoreColors(state.rendererDiv,state.midiAppearance);
  drawMidiRange(state);
  actions.refreshNoteHighlights?.(); actions.updateInsertionCursor?.();
}

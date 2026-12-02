// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiInteractivePointer.mjs
// This module routes pointer events in wrapped multitrack systems to the existing MIDI editing handlers using canonical track identities and editor-relative geometry.
import { rectangleIntersects } from './MidiEditorHelpers.mjs';

export function installInteractivePointer(state, selectTrack, isActive, actions) {
  const host = state.rendererDiv, down = host.onpointerdown, move = host.onpointermove;
  host.onpointerdown = event => {
    if (!isActive() || event.button > 0) return;
    const y = event.clientY - host.getBoundingClientRect().top, row = state.wrappedLayout.systemForY(y), staff = state.wrappedLayout.staffAtY(y);
    if (row < 0 || !staff) return;
    if (staff.track !== state.scoreTrack) {
      const previous = (event.ctrlKey || event.metaKey) ? actions.selectionSnapshot?.() : null;
      selectTrack(staff.track, { preservePlayback: true });
      if (state.scoreTrack !== staff.track) return;
      if (previous?.ids?.length) { const current = actions.selectionSnapshot(); actions.restoreSelection({ ...current, ids: previous.ids, primary: previous.primary, anchor: previous.anchor }); }
      return host.onpointerdown(event);
    }
    state.activeWrappedRow = row; down(event);
  };
  host.onpointermove = event => {
    move(event);
    if (state.marqueeState && actions.restoreSelection && state.renderedAllHitBoxes?.length) {
      const origin = host.getBoundingClientRect(), start = state.marqueeState, x = event.clientX - origin.left, y = event.clientY - origin.top;
      const rect = { x: Math.min(start.startX, x), y: Math.min(start.startY, y), w: Math.abs(x - start.startX), h: Math.abs(y - start.startY) };
      const ids = [...new Set(state.renderedAllHitBoxes.filter(item => rectangleIntersects(rect, item.box)).map(item => item.id))];
      const snapshot = actions.selectionSnapshot(); actions.restoreSelection({ ...snapshot, ids, primary: ids.at(-1) ?? null, anchor: ids[0] ?? null }); actions.refreshNoteHighlights?.();
    }
  };
}

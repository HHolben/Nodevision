// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMultiPointer.mjs
// This module routes pointer interactions to the track owning a visible staff. It preserves the existing note selection and drag handlers by converting the staff's vertical coordinate to their active-staff coordinate system.
import { rectangleIntersects } from './MidiEditorHelpers.mjs';
import { staffAtY } from './MidiMultiLayout.mjs';
export function installMultiPointer(state, selectTrack, isActive = () => true, actions = null) {
  const host = state.rendererDiv, down = host.onpointerdown, move = host.onpointermove;
  function translated(event, offset) {
    return { button: event.button, clientX: event.clientX, clientY: event.clientY - offset, pointerId: event.pointerId,
      ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey, altKey: event.altKey };
  }
  host.onpointerdown = event => {
    if (!isActive() || event.button > 0) return;
    const y = event.clientY - host.getBoundingClientRect().top, staff = staffAtY(state.multitrackLayout, y);
    if (!staff) return;
    if (staff.track !== state.scoreTrack) {
      const previous = (event.ctrlKey || event.metaKey) ? actions?.selectionSnapshot?.() : null;
      selectTrack(staff.track, { preservePlayback: true });
      if (state.scoreTrack !== staff.track) return;
      if (previous?.ids?.length) {
        const current = actions.selectionSnapshot();
        actions.restoreSelection({ ...current, ids: previous.ids, primary: previous.primary, anchor: previous.anchor });
      }
      return host.onpointerdown(event);
    }
    down(translated(event, staff.top));
    if (state.marqueeState?.el) state.marqueeState.el.style.transform = `translateY(${staff.top}px)`;
  };
  host.onpointermove = event => {
    const staff = state.multitrackLayout?.staves.find(item => item.track === state.scoreTrack);
    if (!staff) return;
    move(translated(event, staff.top));
    if (state.marqueeState && actions?.restoreSelection && state.renderedAllHitBoxes?.length) {
      const origin=host.getBoundingClientRect(), start=state.marqueeState;
      const x=event.clientX-origin.left, y=event.clientY-origin.top, startY=start.startY+staff.top;
      const rect={x:Math.min(start.startX,x),y:Math.min(startY,y),w:Math.abs(x-start.startX),h:Math.abs(y-startY)};
      const ids=[...new Set(state.renderedAllHitBoxes.filter(item=>rectangleIntersects(rect,item.box)).map(item=>item.id))];
      const snapshot=actions.selectionSnapshot();
      actions.restoreSelection({ ...snapshot, ids, primary:ids.at(-1) ?? null, anchor:ids[0] ?? null });
      actions.refreshNoteHighlights?.();
    }
  };
}

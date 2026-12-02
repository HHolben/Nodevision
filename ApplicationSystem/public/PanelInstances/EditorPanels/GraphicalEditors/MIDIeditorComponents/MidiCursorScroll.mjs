// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCursorScroll.mjs
// Keep the active musical caret visible in continuous and zoomed system presentations.
export function scrollMidiCaretIntoView(context) {
  const area = context.editorAreaDiv, layout = context.multitrackLayout;
  const staff = layout?.staves.find(item => item.track === context.scoreTrack);
  if (!area || !staff) return;
  const wrapped = context.wrappedLayout, tick = context.insertionCursor.tick;
  const row = wrapped?.systemForTick(tick >= wrapped.timelineEnd ? Math.max(0, wrapped.timelineEnd - 0.001) : tick);
  const system = row >= 0 ? wrapped.systems[row] : null;
  if (wrapped && !system) return;
  const x = system ? system.xForTick(tick) * wrapped.zoom : layout.xForTick(tick), y = context.rendererDiv.offsetTop + (system?.top || 0) + staff.top * (wrapped?.zoom || 1);
  let left = area.scrollLeft, top = area.scrollTop;
  if (x < left + 20) left = Math.max(0, x - 20);
  else if (x > left + area.clientWidth - 20) left = x - area.clientWidth + 20;
  if (y < top) top = Math.max(0, y - 20);
  else if (y + 120 * (wrapped?.zoom || 1) > top + area.clientHeight) top = Math.max(0, y + 120 * (wrapped?.zoom || 1) - area.clientHeight);
  if (left !== area.scrollLeft || top !== area.scrollTop) area.scrollTo({ left, top, behavior: 'auto' });
}

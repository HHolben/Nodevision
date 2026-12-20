// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiInteractiveSystems.mjs
// This module derives interactive system geometry from the same complete-measure timeline used for publication. It maps canonical ticks and visible staff positions without changing notes, track visibility or document timing.
import { createMultiLayout, staffAtY } from './MidiMultiLayout.mjs';
import { createMeasureSystems } from './MidiMeasureSystems.mjs';
import { systemForTick } from './MidiSystemNavigation.mjs';

export function createInteractiveSystems(doc, visibility, active, width, hiddenLyrics = null, requestedZoom = 1, extraMeasure = false) {
  const zoom = Math.max(0.5, Math.min(2, Number(requestedZoom) || 1)), logicalWidth = width / zoom;
  const timeline = createMultiLayout(doc, visibility, active, logicalWidth, hiddenLyrics, extraMeasure);
  const height = timeline.height + 30, systemHeight = height * zoom;
  const systems = timeline.staves.length ? createMeasureSystems(doc, timeline, logicalWidth, timeline.staves, height) : [];
  let widest = logicalWidth;
  for (const [index, system] of systems.entries()) { system.index = index; system.top = index * systemHeight; system.timelineEnd = system.end; widest = Math.max(widest, system.width); }
  return { ...timeline, systems, zoom, systemHeight, height: systems.length * systemHeight, width: widest * zoom,
    systemForTick: tick => systemForTick(systems, tick),
    systemForY: y => y >= 0 && y < systems.length * systemHeight ? Math.floor(y / systemHeight) : -1,
    staffAtY: y => { const index = y >= 0 && y < systems.length * systemHeight ? Math.floor(y / systemHeight) : -1; return index < 0 ? null : staffAtY(systems[index], (y - systems[index].top) / zoom); } };
}

export function visibleInteractiveSystems(layout, top, height, overscan = 1) {
  if (!layout.systems.length) return { first: 0, end: -1 };
  const last = layout.systems.length - 1;
  const first = Math.max(0, Math.min(last, Math.floor(Math.max(0, top) / layout.systemHeight) - overscan));
  const end = Math.max(first, Math.min(last, Math.floor((Math.max(0, top) + Math.max(0, height)) / layout.systemHeight) + overscan));
  return { first, end };
}

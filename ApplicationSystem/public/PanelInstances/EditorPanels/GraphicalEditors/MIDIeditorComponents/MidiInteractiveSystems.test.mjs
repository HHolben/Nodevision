// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiInteractiveSystems.test.mjs
// These tests verify shared multitrack system geometry, canonical tick lookup and bounded visible ranges across resize and long-score layouts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { longScoreFixture } from '../../../../../../scripts/midi-m22-fixtures.mjs';
import { parseMidiDocument } from './MidiDocument.mjs';
import { createInteractiveSystems, visibleInteractiveSystems } from './MidiInteractiveSystems.mjs';

test('interactive systems align tracks and map distant timing across reflow', () => {
  const doc = parseMidiDocument(longScoreFixture(1024, 3)), visibility = { isVisible: () => true };
  const narrow = createInteractiveSystems(doc, visibility, doc.tracks[0], 500);
  const wide = createInteractiveSystems(doc, visibility, doc.tracks[0], 1200);
  assert.ok(narrow.systems.length >= wide.systems.length);
  const tick = 768 * 4 * doc.division, row = narrow.systemForTick(tick), widerRow = wide.systemForTick(tick);
  assert.ok(row > 0 && widerRow > 0);
  for (const [layout, index] of [[narrow, row], [wide, widerRow]]) {
    const system = layout.systems[index];
    assert.equal(system.staves.length, 3);
    assert.deepEqual(system.staves.map(staff => staff.clef), ['treble', 'alto', 'bass']);
    assert.ok(Math.abs(system.tickForX(system.xForTick(tick)) - tick) < 1e-8);
    assert.equal(layout.systemForY(system.top + 1), index);
    assert.equal(layout.staffAtY(system.top + system.staves[1].top + 10).track, doc.tracks[1]);
    const range = visibleInteractiveSystems(layout, system.top, layout.systemHeight);
    assert.ok(range.end - range.first <= 3);
  }
  assert.equal(narrow.systems.at(-1).end, 1024 * 4 * doc.division);
  const zoomed = createInteractiveSystems(doc, visibility, doc.tracks[0], 1200, null, 1.5), index = zoomed.systemForTick(tick);
  assert.equal(zoomed.zoom, 1.5);
  assert.equal(zoomed.staffAtY(zoomed.systems[index].top + (zoomed.staves[1].top + 10) * 1.5).track, doc.tracks[1]);
  assert.equal(zoomed.systemForY(zoomed.systems[index].top + 1), index);
});

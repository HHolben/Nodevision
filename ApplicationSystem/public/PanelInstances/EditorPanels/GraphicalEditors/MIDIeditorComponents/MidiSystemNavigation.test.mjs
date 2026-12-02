// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiSystemNavigation.test.mjs
// These tests verify navigation at system boundaries and distant measures using the same shared layout consumed by the viewer and publication renderer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { systemForTick, systemForMeasure } from './MidiSystemNavigation.mjs';
import { longScoreFixture } from '../../../../../../scripts/midi-m22-fixtures.mjs';
import { parseMidiDocument } from './MidiDocument.mjs';
import { createPublishedLayout } from './MidiPublishedLayout.mjs';

test('resolve distant measures and exact system boundaries on one shared timeline', () => {
  const doc = parseMidiDocument(longScoreFixture(1024, 3));
  const { systems } = createPublishedLayout(doc, { isVisible: () => true }, 800);
  for (const number of [1, 32, 128, 512, 1024]) {
    const index = systemForMeasure(systems, number), system = systems[index];
    assert.ok(system.measures.some(measure => measure.number === number));
    assert.equal(systemForTick(systems, system.start), index);
    if (index + 1 < systems.length) assert.equal(systemForTick(systems, system.end), index + 1);
  }
  assert.equal(systemForMeasure(systems, 1025), -1);
  assert.equal(systemForTick(systems, systems.at(-1).end), -1);
});

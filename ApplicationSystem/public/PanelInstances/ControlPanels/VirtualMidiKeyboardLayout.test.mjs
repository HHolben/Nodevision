// Nodevision/ApplicationSystem/public/PanelInstances/ControlPanels/VirtualMidiKeyboardLayout.test.mjs
// This module verifies responsive virtual keyboard geometry and MIDI pitch limits across panel widths. It checks the relationship between black keys and adjacent white keys without relying on browser rendering.
import test from 'node:test';
import assert from 'node:assert/strict';
import { keyboardLayout, MAX_WHITE_KEY_WIDTH } from './VirtualMidiKeyboardLayout.mjs';

test('keyboard grows existing keys then exposes additional notes without changing its start', () => {
  const narrow = keyboardLayout(60, 510), middle = keyboardLayout(60, 1360), wide = keyboardLayout(60, 2200);
  assert.equal(narrow.whiteKeys.length, 15);
  assert.equal(middle.whiteKeys.length, 15);
  assert.ok(middle.whiteWidth > narrow.whiteWidth);
  assert.ok(wide.whiteKeys.length > middle.whiteKeys.length);
  for (const layout of [narrow, middle, wide]) {
    assert.equal(layout.whiteKeys[0], 60);
    assert.ok(layout.whiteWidth <= MAX_WHITE_KEY_WIDTH);
    assert.ok(layout.whiteWidth * (layout.whiteKeys.length + 2) <= (layout === narrow ? 510 : layout === middle ? 1360 : 2200));
    for (const black of layout.blackKeys) {
      assert.equal(black.midi, layout.whiteKeys[black.after - 1] + 1);
      assert.equal(layout.whiteKeys[black.after], black.midi + 1);
    }
  }
});

test('keyboard stops at MIDI limits and includes MIDI zero', () => {
  const low = keyboardLayout(0, 3000), high = keyboardLayout(120, 3000);
  assert.equal(low.whiteKeys[0], 0);
  assert.deepEqual(high.whiteKeys, [120, 122, 124, 125, 127]);
  assert.deepEqual(high.blackKeys.map(key => key.midi), [121, 123, 126]);
  assert.ok([...high.whiteKeys, ...high.blackKeys.map(key => key.midi)].every(midi => midi <= 127));
});

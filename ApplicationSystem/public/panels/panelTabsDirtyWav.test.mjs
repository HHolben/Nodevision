// Nodevision/ApplicationSystem/public/panels/panelTabsDirtyWav.test.mjs
// This module verifies that an inactive WAV editor retains its own unsaved recording guard when another tab is active.

import test from 'node:test';
import assert from 'node:assert/strict';
import { tabLooksDirty } from './panelTabsDirty.mjs';

test('inactive WAV document with unsaved recording is dirty independently of global state', () => {
  const contentElement = { querySelector(selector) { return selector === '[data-nv-wav-editor]' ? { __nvWavApi: { isDirty: () => true } } : null; } };
  assert.equal(tabLooksDirty({ contentElement, tabId: 'wav', panelType: 'GraphicalEditor' }, { activeTabId: 'other' }), true);
});

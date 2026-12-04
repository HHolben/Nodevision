// Nodevision/ApplicationSystem/public/callbackLoader.test.mjs
// Exercise toolbar callback validation without loading untrusted modules.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCallback } from './callbackLoader.mjs';

test('rejects paths in callback category and key while retaining built-in callbacks', async () => {
  const previousAlert = globalThis.alert;
  const alerts = [];
  globalThis.alert = message => alerts.push(message);
  try {
    for (const [category, key] of [['file', '../../Notebook/evil'], ['../Notebook', 'evil'], ['file', 'evil.mjs']]) {
      (await loadCallback(category, key))();
    }
    assert.deepEqual(alerts, Array(3).fill('Invalid toolbar callback.'));
    assert.equal(typeof await loadCallback('draw', 'svgModeRotate'), 'function');
  } finally {
    if (previousAlert === undefined) delete globalThis.alert;
    else globalThis.alert = previousAlert;
  }
});

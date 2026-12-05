// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HTMLeditorImplParts/RegisterHTMLFallbackHotkeys.test.mjs
// Verify fallback formatting cannot intercept another modified or handled shortcut.
import test from 'node:test';
import assert from 'node:assert/strict';
import { htmlFallbackKey } from './HTMLFallbackKey.mjs';

test('HTML fallback respects modifiers and handled events', () => {
  const event = extra => ({ key: 'b', ctrlKey: true, ...extra });
  for (const extra of [{ altKey:true }, { metaKey:true }, { defaultPrevented:true }, { isComposing:true }]) assert.equal(htmlFallbackKey(event(extra)), '');
  assert.equal(htmlFallbackKey(event({})), 'Control+b');
  assert.equal(htmlFallbackKey({ key:'Z', ctrlKey:true, shiftKey:true }), 'Control+Shift+z');
});

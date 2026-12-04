// Nodevision/ApplicationSystem/public/PanelInstances/Common/Layers/HtmlEditorInertScripts.test.mjs
// Verify editor-only handler markers are removed from detached save copies.

import test from 'node:test';
import assert from 'node:assert/strict';
import { inertHandlerAttribute, inertHandlerType, restoreEditorHandlerScripts } from './HtmlEditorInertScripts.mjs';

function script(type) {
  const attributes = new Map([['type', type], [inertHandlerAttribute, '']]);
  return { attributes, getAttribute: name => attributes.get(name) ?? null, removeAttribute: name => attributes.delete(name) };
}

test('restores ordinary script type on detached save copies', () => {
  const element = script(inertHandlerType);
  restoreEditorHandlerScripts({ querySelectorAll: () => [element] });
  assert.equal(element.attributes.has('type'), false);
  assert.equal(element.attributes.has(inertHandlerAttribute), false);
});

test('refuses a changed marker rather than silently altering the script type', () => {
  const element = script('module');
  assert.throws(() => restoreEditorHandlerScripts({ querySelectorAll: () => [element] }), /unexpected type/);
  assert.equal(element.attributes.get('type'), 'module');
});

// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameValidation.test.mjs
// This module tests that only a successful explicit deletion can authorize a deliberately empty document.

import assert from 'node:assert/strict';
import { createHtmlFrameValidation } from './HtmlFrameValidation.mjs';

const original = '<!doctype html><html><head></head><body><p>important</p></body></html>';
const empty = '<!doctype html><html><head></head><body></body></html>';
let current = original;
const guard = createHtmlFrameValidation({ path: 'page.html', content: () => current, originalContent: () => original });
assert.throws(() => guard.validate(empty), /empty document/);
assert.throws(() => guard.withOperation({ type: 'move' }, () => guard.validate(empty)), /empty document/);
assert.throws(() => guard.withOperation({ type: 'detach' }, () => { guard.validate(empty); throw Error('rollback'); }), /rollback/);
assert.throws(() => guard.validate(empty), /empty document/, 'a failed deletion grants no authorization');
guard.withOperation({ type: 'detach' }, () => { guard.validate(empty); current = empty; return true; });
assert.doesNotThrow(() => guard.validate(empty));
current = original; guard.update();
assert.throws(() => guard.validate(empty), /empty document/, 'restored meaningful content reinstates the guard');

// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlControlledPolicy.test.mjs
// This module tests conservative CSS projection without applying authored resource-bearing declarations.

import assert from 'node:assert/strict';
import { controlledStyle } from './HtmlControlledPolicy.mjs';

assert.equal(controlledStyle('background:url("/probe?a=1;b=2"); color: red; font-weight: bold; text-align: center'), 'font-weight: bold; text-align: center;');
assert.equal(controlledStyle('font-weight: normal !important; font-weight: bold'), 'font-weight: normal !important;');
assert.equal(controlledStyle('font-weight: normal !important; font-weight: bold !important'), 'font-weight: bold !important;');
assert.equal(controlledStyle('--unrelated: url(/probe); text-align: right'), 'text-align: right;');
for (const value of ['font: bold 12px serif', 'all: unset', 'font-weight: var(--value)', 'text-align: left /* comment */',
  'background: url(/unfinished', 'text-align: left } @import url(/probe); a { color: red', 'font\\2d weight: bold']) {
  assert.equal(controlledStyle(value), null, value);
}

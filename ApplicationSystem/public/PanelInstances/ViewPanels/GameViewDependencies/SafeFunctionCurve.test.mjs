// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/SafeFunctionCurve.test.mjs
// Verify supported curves and reject authored JavaScript without evaluating it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { compileSafeFunctionCurve, safeFunctionCurveOrDefault } from './SafeFunctionCurve.mjs';

test('ordinary Math curves, powers and scientific notation retain numeric behavior', () => {
  assert.ok(Math.abs(compileSafeFunctionCurve('Math.sin(x) + Math.cos(x)')(0) - 1) < 1e-12);
  assert.equal(compileSafeFunctionCurve('Math.pow(x, 2) + 1e2')(-3), 100);
  assert.equal(compileSafeFunctionCurve('Math.pow(Math.pow(x, 2), 2)')(-2), 16);
  assert.equal(compileSafeFunctionCurve('x ** 2 - Math.PI')(3), 9 - Math.PI);
  assert.equal(compileSafeFunctionCurve('Math.sqrt(x)')(-1), null);
  assert.equal(compileSafeFunctionCurve('x * 1000')(2), 100);
});

test('JavaScript, member access and excessive expressions are rejected without side effects', () => {
  globalThis.__nvCurveProbe = 0;
  for (const expression of [
    '(globalThis.__nvCurveProbe = 1, Math.sin(x))', 'Math.constructor("return globalThis")()',
    'constructor(x)', 'x.toString()', 'Math["sin"](x)', '1; globalThis.__nvCurveProbe=1',
    '('.repeat(33) + 'x' + ')'.repeat(33), 'x'.repeat(513), 'Math.pow(x, 2, 3)'
  ]) assert.throws(() => compileSafeFunctionCurve(expression));
  assert.equal(globalThis.__nvCurveProbe, 0);
  const warn = console.warn; console.warn = () => {};
  try { assert.equal(safeFunctionCurveOrDefault('(globalThis.__nvCurveProbe=1, x)')(0.5), Math.sin(0.5)); }
  finally { console.warn = warn; delete globalThis.__nvCurveProbe; }
});

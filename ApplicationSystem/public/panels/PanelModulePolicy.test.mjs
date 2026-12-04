// Nodevision/ApplicationSystem/public/panels/PanelModulePolicy.test.mjs
// Verify panel imports cannot escape application-owned module paths.

import test from 'node:test';
import assert from 'node:assert/strict';
import { isPanelIdentifier, isTrustedPanelModulePath } from './PanelModulePolicy.mjs';

test('accepts ordinary panel names and application modules', () => {
  for (const name of ['FileView', 'GraphicalEditor', 'PngAnalysis', 'Panel_1', 'Panel-2']) assert.equal(isPanelIdentifier(name), true);
  const base = 'http://localhost:3000/panels/panelManager.mjs';
  for (const path of ['../PanelInstances/InfoPanels/Example.mjs', '/PanelInstances/ViewPanels/FileView.mjs', '/panels/Example.mjs']) {
    assert.equal(isTrustedPanelModulePath(path, base), true);
  }
});

test('rejects traversal, external modules, executable URL tricks and invalid names', () => {
  for (const name of ['../../Notebook/evil', 'x.mjs', '<img src=x>', '', 'Panel%2fOther', 'a?b']) assert.equal(isPanelIdentifier(name), false);
  const base = 'http://localhost:3000/panels/panelManager.mjs';
  for (const path of ['/Notebook/evil.mjs', '../PanelInstances/../../Notebook/evil.mjs', '/PanelInstances/%2e%2e/Notebook/evil.mjs',
    'https://other.example/PanelInstances/InfoPanels/Evil.mjs', 'data:text/javascript,alert(1)', '/PanelInstances/Test.mjs?x=1', '/PanelInstances/x%2fy.mjs']) {
    assert.equal(isTrustedPanelModulePath(path, base), false);
  }
});

// Nodevision/ApplicationSystem/public/ToolbarCallbacks/insert/utils/insertHelpers.test.mjs
// Tests heading editor resolution for retained HTML tabs and legacy editor fallback.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveHeadingEditor } from './insertHelpers.mjs';

test('heading insertion resolves the active HTML tab instead of a retained inactive editor', () => {
  const active = { isConnected: true }, legacy = {};
  const cell = { contains: node => node === active, __nvPanelTabs: { activeTabId:'b', tabs:[{tabId:'b',contentElement:{contains:node=>node===active}}] } };
  globalThis.window = { activeCell:cell, __nvActiveHtmlEditorContext:{editorElement:active}, NodevisionState:{currentMode:'HTMLediting'} };
  globalThis.document = { querySelector: () => ({querySelector:()=>legacy}) };
  assert.equal(resolveHeadingEditor(), active);
  cell.__nvPanelTabs.activeTabId = 'other';
  assert.equal(resolveHeadingEditor(), null);
  window.activeCell = null;
  window.__nvActivePanelElement = { contains: node => node === active };
  assert.equal(resolveHeadingEditor(), active);
  window.NodevisionState.currentMode = 'CodeEditing';
  assert.equal(resolveHeadingEditor(), legacy);
  delete globalThis.window; delete globalThis.document;
});

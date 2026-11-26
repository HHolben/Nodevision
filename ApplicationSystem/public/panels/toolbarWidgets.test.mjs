// Nodevision/ApplicationSystem/public/panels/toolbarWidgets.test.mjs
// These tests verify that toolbar widget cleanup releases registered resources and prevents repeated disposal of the same host.
import assert from 'node:assert/strict';
import { attachToolbarScript, cleanupToolbarWidgets } from './toolbarWidgets.mjs';

let first = 0, second = 0, directory = 0;
const live = { __nvCleanupLiveFileViewerToggle() { first++; } };
const drawing = { __nvCleanupSvgDrawingAssistWidget() { second++; } };
const appearance = { __nvDirectoryAppearanceCleanup() { directory++; } };
const toolbar = { children: [live, drawing, appearance] };
cleanupToolbarWidgets(toolbar);
assert.equal(first, 1);
assert.equal(second, 1);
assert.equal(directory, 1);

// A widget import that settles after removal must not initialize its old host.
await import('../ToolbarJSONfiles/fileViewerLiveToggleWidget.mjs');
const discarded = {};
const pending = attachToolbarScript({ script: 'fileViewerLiveToggleWidget.mjs' }, discarded);
cleanupToolbarWidgets({ children: [discarded] });
await pending;
assert.equal(discarded.__nvToolbarDiscarded, true);
assert.equal(discarded.__nvCleanupLiveFileViewerToggle, undefined);
assert.equal(live.__nvToolbarDiscarded, true);
assert.equal(drawing.__nvToolbarDiscarded, true);
cleanupToolbarWidgets(toolbar);
assert.equal(first, 1, 'cleanup remains idempotent for a retained host');
assert.equal(second, 1);
assert.equal(directory, 1, 'directory cleanup remains idempotent');

// Asynchronous widget failures belong to the loader and must not become unhandled rejections.
const originalWarn = console.warn;
const warnings = [];
console.warn = (...args) => warnings.push(args);
try {
  await attachToolbarScript({script: '/panels/toolbarWidgetsAsyncTestFixture.mjs'}, {});
  assert.equal(warnings.length, 1);
  assert.match(String(warnings[0][2]), /Synthetic widget initialization failure/);
} finally {
  console.warn = originalWarn;
}

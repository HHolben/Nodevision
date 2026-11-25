// Nodevision/ApplicationSystem/public/panels/toolbarWidgets.test.mjs
// These tests verify that toolbar widget cleanup releases registered resources and prevents repeated disposal of the same host.
import assert from 'node:assert/strict';
import { attachToolbarScript, cleanupToolbarWidgets } from './toolbarWidgets.mjs';

let first = 0, second = 0;
const live = { __nvCleanupLiveFileViewerToggle() { first++; } };
const drawing = { __nvCleanupSvgDrawingAssistWidget() { second++; } };
const toolbar = { children: [live, drawing] };
cleanupToolbarWidgets(toolbar);
assert.equal(first, 1);
assert.equal(second, 1);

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

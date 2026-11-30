// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/WorldDraftCompletion.test.mjs
// These tests verify that saving a world does not discard a different retained draft for the same path.

import test from 'node:test';
import assert from 'node:assert/strict';
import { stageWorldDraft, readWorldDraft, clearWorldDraft } from '../../../MetaWorld/WorldDocumentDrafts.mjs';
import { clearSavedWorldDraft } from './WorldDraftCompletion.mjs';

test('only a matching saved definition clears a retained draft', () => {
  const draft = { name: 'retained draft', metadata: { lastSavedAt: 'old' }, objects: [] };
  stageWorldDraft('draft-test.html', draft, '<html></html>');
  assert.equal(clearSavedWorldDraft('draft-test.html', { ...draft, name: 'different world' }, '<html></html>'), false);
  assert.deepEqual(readWorldDraft('draft-test.html', '<html></html>'), draft);
  assert.equal(clearSavedWorldDraft('draft-test.html', draft, '<html>different source</html>'), false);
  assert.deepEqual(readWorldDraft('draft-test.html', '<html></html>'), draft);
  assert.equal(clearSavedWorldDraft('draft-test.html', { ...draft, metadata: { lastSavedAt: 'new' } }, '<html></html>'), true);
  assert.equal(readWorldDraft('draft-test.html', '<html></html>'), null);
  clearWorldDraft('draft-test.html');
});

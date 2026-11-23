// Nodevision/ApplicationSystem/public/panels/worldMapToolbar.test.mjs
// This module checks the World Map toolbar command's declarative mode and creature restrictions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { evaluateToolbarItemState } from './toolbarConditions.mjs';

test('world map command is available only in world editing modes and not for creatures', async () => {
  const items = JSON.parse(await readFile(new URL('../ToolbarJSONfiles/editToolbar.json', import.meta.url), 'utf8'));
  const entries = items.filter(item => item.callbackKey === 'editWorldMap');
  assert.equal(entries.length, 1);
  const item = entries[0];
  for (const mode of ['Virtual World Editing', 'VR World Editing']) {
    assert.equal(evaluateToolbarItemState(item, {state: {currentMode: mode, worldMapNotCreature: true}}).visible, true);
    assert.equal(evaluateToolbarItemState(item, {state: {currentMode: mode, worldMapNotCreature: false}}).visible, false);
  }
  for (const mode of ['Virtual World Viewing', 'VR World Viewing', 'HTMLediting', 'CodeEditing', 'CreatureDesigner']) {
    assert.equal(evaluateToolbarItemState(item, {state: {currentMode: mode, worldMapNotCreature: true}}).visible, false);
  }
});

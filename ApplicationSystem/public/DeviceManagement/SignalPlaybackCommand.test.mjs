import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getNodevisionCommandDefinition } from '../Commands/NodevisionCommandRegistry.mjs';
import { toolbarRowsFromItems } from '../Controls/ControlsMetadata.mjs';

test('Play Signal is a registered user command and appears in View toolbar mapping metadata', async () => {
  const definition = getNodevisionCommandDefinition('wav.playSignal');
  assert.equal(definition.label, 'Play Signal'); assert.equal(definition.sessionSafe, false);
  const items = JSON.parse(await readFile(new URL('../ToolbarJSONfiles/viewToolbar.json', import.meta.url)));
  assert.ok(toolbarRowsFromItems('/ToolbarJSONfiles/viewToolbar.json', items).some(row => row.id === 'wav.playSignal' && row.location === 'View > Play Signal'));
});

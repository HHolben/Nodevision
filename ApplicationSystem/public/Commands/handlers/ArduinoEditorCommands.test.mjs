import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getNodevisionCommandDefinition } from '../NodevisionCommandRegistry.mjs';
import { toolbarRowsFromItems } from '../../Controls/ControlsMetadata.mjs';

test('Arduino editor and insertion commands are discoverable in control mappings', async () => {
  const edit = JSON.parse(await readFile(new URL('../../ToolbarJSONfiles/editToolbar.json', import.meta.url), 'utf8'));
  const insert = JSON.parse(await readFile(new URL('../../ToolbarJSONfiles/insertToolbar.json', import.meta.url), 'utf8'));
  for (const [id, location, file, items] of [
    ['arduino.openLogic', 'Edit > Logic Editor', '/ToolbarJSONfiles/editToolbar.json', edit],
    ['arduino.openWeb', 'Edit > Graphical Editor', '/ToolbarJSONfiles/editToolbar.json', edit],
    ['arduino.openSource', 'Edit > Arduino Source Editor', '/ToolbarJSONfiles/editToolbar.json', edit],
    ['iot.insertWebpage', 'Insert > Webpage', '/ToolbarJSONfiles/insertToolbar.json', insert],
    ['iot.insertButton', 'Insert > Button', '/ToolbarJSONfiles/insertToolbar.json', insert],
    ['iot.insertDisplay', 'Insert > Variable Display', '/ToolbarJSONfiles/insertToolbar.json', insert],
  ]) {
    assert.ok(getNodevisionCommandDefinition(id), id);
    assert.ok(toolbarRowsFromItems(file, items).some(row => row.id === id && row.location === location), location);
  }
});

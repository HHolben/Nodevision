// Nodevision/ApplicationSystem/public/panels/toolbarModuleManifests.test.mjs
// Keep application toolbar declarations compatible with the module path policies.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { isPanelIdentifier } from './PanelModulePolicy.mjs';
import { resolveToolbarScriptPath } from './toolbarWidgets.mjs';

test('built-in toolbar declarations use supported module identifiers', async () => {
  const directory = new URL('../ToolbarJSONfiles/', import.meta.url);
  let widgetCount = 0, callbackCount = 0;
  function visit(value, file) {
    if (!value || typeof value !== 'object') return;
    for (const [key, item] of Object.entries(value)) {
      if (key === 'script' && typeof item === 'string') {
        widgetCount++;
        assert.ok(resolveToolbarScriptPath(item), `${file}: unsupported widget ${item}`);
      }
      if ((key === 'callbackKey' || key === 'ToolbarCategory') && item) {
        callbackCount++;
        assert.ok(isPanelIdentifier(item), `${file}: unsupported ${key} ${item}`);
      }
      visit(item, file);
    }
  }
  for (const file of await fs.readdir(directory)) {
    if (file.endsWith('.json')) visit(JSON.parse(await fs.readFile(new URL(file, directory), 'utf8')), file);
  }
  assert.ok(widgetCount && callbackCount, 'expected built-in toolbar declarations');
});

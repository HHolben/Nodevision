// Nodevision/ApplicationSystem/public/TemplateSystem/TemplateFormEnhancers.test.mjs
// Verify authored template enhancement declarations cannot import executable modules.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTemplateEnhancer, templateFormModule } from './TemplateFormEnhancers.mjs';

test('declarative templates work without executing enhancement modules', async () => {
  assert.equal(await loadTemplateEnhancer({ content: '<p>Ordinary template</p>' }), null);
  const content = '<img src="/private"><div data-nodevision-template-form-module="/Notebook/evil.mjs"></div>';
  assert.equal(templateFormModule(content), '/Notebook/evil.mjs');
  await assert.rejects(loadTemplateEnhancer({ content }), /enhancement modules are unavailable/i);
  assert.equal(templateFormModule('<template><div data-nodevision-template-form-module="/hidden.mjs"></div></template>'), '');
});

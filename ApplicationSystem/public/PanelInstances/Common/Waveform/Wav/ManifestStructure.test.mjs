// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/ManifestStructure.test.mjs
// Deep or very wide untrusted metadata must not reach later JSON serialization.
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateManifestStructure } from './ManifestStructure.mjs';

test('manifest structure bounds nesting and total values', () => {
  let nested = 1; for (let i = 0; i < 32; i++) nested = { child: nested };
  assert.doesNotThrow(() => validateManifestStructure(nested));
  assert.throws(() => validateManifestStructure({ child: nested }), /too complex/);
  assert.throws(() => validateManifestStructure(nested, { maxDepth: 31 }), /too complex/);
  assert.doesNotThrow(() => validateManifestStructure(Array(19999).fill(null)));
  assert.throws(() => validateManifestStructure(Array(20000).fill(null)), /too complex/);
});

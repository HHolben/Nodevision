// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/platform.test.mjs
// This test registers the Linux persistence adapter with the shared behavioral contract and verifies unsupported platform selection. It does not install or simulate filesystem implementations for other systems.
import test from 'node:test';
import assert from 'node:assert/strict';
import { persistenceAdapterForPlatform } from './platform.mjs';
import { registerPersistenceContract } from './adapterContract.test.mjs';

test('unsupported platforms fail without choosing a fallback adapter', () => {
  for (const platform of ['win32', 'darwin', 'unknown']) {
    assert.throws(() => persistenceAdapterForPlatform(platform), { code: 'UNSUPPORTED_PERSISTENCE_PLATFORM' });
  }
});
if (process.platform === 'linux') registerPersistenceContract('Linux', persistenceAdapterForPlatform());

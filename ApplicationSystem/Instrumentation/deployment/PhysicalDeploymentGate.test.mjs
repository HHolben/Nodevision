// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalDeploymentGate.test.mjs
// Tests use synthetic policy and a rejected CLI argument; no physical browser or device is launched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { parsePhysicalDeploymentPolicy } from './PhysicalDeploymentGate.mjs';

const encode = value => Buffer.from(JSON.stringify(value));
test('physical policy requires distinct identities, separate private locations and pinned keys', () => {
  const policy = { version: 1, purpose: 'physical-microphone', protectedUid: 1001, ordinaryUid: 1000, profileRoot: '/protected/profiles', recordingDirectory: '/protected/recordings', reviewKeySha256: 'a'.repeat(64), releaseKeySha256: 'b'.repeat(64) };
  assert.equal(parsePhysicalDeploymentPolicy(encode(policy)).protectedUid, 1001);
  for (const change of [{ protectedUid: 0 }, { ordinaryUid: 1001 }, { profileRoot: '/protected' }, { recordingDirectory: '../recordings' }, { reviewKeySha256: 'bad' }, { reviewKeySha256: policy.releaseKeySha256 }, { enabled: true }]) assert.throws(() => parsePhysicalDeploymentPolicy(encode({ ...policy, ...change })));
});
test('the physical launcher rejects command-line overrides before any device access', async () => {
  const execute = promisify(execFile), launcher = fileURLToPath(new URL('./PhysicalLauncher.mjs', import.meta.url));
  await assert.rejects(execute(process.execPath, [launcher, '--force'], { timeout: 5000, env: { PATH: '/usr/bin:/bin', LANG: 'C' } }), error => error.code !== 0 && /clean, unprivileged Linux process/.test(error.stderr));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readTrustedMicrophoneShellSetting, resolveTrustedMicrophoneShell } from './trustedMicrophoneShellConfig.mjs';

test('microphone shell is disabled by default and accepts only a boolean setting', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nv-mic-config-'));
  try {
    assert.equal(readTrustedMicrophoneShellSetting(root), null);
    assert.equal(resolveTrustedMicrophoneShell({ env: {} }), false);
    fs.mkdirSync(path.join(root, 'ServerSettings'));
    const config = path.join(root, 'ServerSettings', 'Instrumentation.json');
    fs.writeFileSync(config, '{"trustedMicrophoneShell":"true"}');
    assert.equal(readTrustedMicrophoneShellSetting(root), null);
    fs.writeFileSync(config, '{"trustedMicrophoneShell":true}');
    assert.equal(readTrustedMicrophoneShellSetting(root), true);
    assert.equal(resolveTrustedMicrophoneShell({ env: {}, installationSetting: readTrustedMicrophoneShellSetting(root) }), true);
    fs.writeFileSync(config, '{invalid');
    assert.equal(readTrustedMicrophoneShellSetting(root), null);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('explicit process and programmatic settings override the installation setting', () => {
  assert.equal(resolveTrustedMicrophoneShell({ env: { NODEVISION_MICROPHONE_SHELL: '0' }, installationSetting: true }), false);
  assert.equal(resolveTrustedMicrophoneShell({ env: { NODEVISION_MICROPHONE_SHELL: '1' }, installationSetting: false }), true);
  assert.equal(resolveTrustedMicrophoneShell({ runtimeSetting: false, env: { NODEVISION_MICROPHONE_SHELL: '1' }, installationSetting: true }), false);
  assert.equal(resolveTrustedMicrophoneShell({ runtimeSetting: true, env: { NODEVISION_MICROPHONE_SHELL: '0' } }), true);
});

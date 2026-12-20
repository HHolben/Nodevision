// Per-installation opt-in for the protected, single-tab microphone workflow.
import fs from 'node:fs';
import path from 'node:path';
import { createServerContext } from '../shared/serverContext.mjs';

export function readTrustedMicrophoneShellSetting(runtimeRoot) {
  const ctx = createServerContext(runtimeRoot ? { runtimeRoot } : {});
  const configPath = path.join(ctx.runtimeRoot, 'ServerSettings', 'Instrumentation.json');
  try {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    return typeof config?.trustedMicrophoneShell === 'boolean' ? config.trustedMicrophoneShell : null;
  } catch {
    return null;
  }
}

// Only an explicit boolean opt-in enables the shell. An environment override
// offers a one-launch rollback without altering the persistent setting.
export function resolveTrustedMicrophoneShell({ runtimeSetting, env = process.env, installationSetting } = {}) {
  if (typeof runtimeSetting === 'boolean') return runtimeSetting;
  if (env?.NODEVISION_MICROPHONE_SHELL === '1') return true;
  if (env?.NODEVISION_MICROPHONE_SHELL === '0') return false;
  return installationSetting === true;
}

// Nodevision/ApplicationSystem/Instrumentation/deployment/LinuxTrustedReview.real-dialog.test.mjs
// Exercises the real Zenity dialogs on an isolated X display, not the deployment gate.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createLinuxTrustedReview } from './LinuxTrustedReview.mjs';

const zenity = process.env.NV_TEST_ZENITY;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function window(title) {
  for (let i = 0; i < 100; i++) {
    try { const ids = execFileSync('/usr/bin/xdotool', ['search', '--onlyvisible', '--name', `^${title}$`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); if (ids) return ids.split('\n').at(-1); } catch {}
    await pause(50);
  }
  throw Error(`Dialog did not appear: ${title}`);
}
async function answer(title, key) {
  const id = await window(title);
  execFileSync('/usr/bin/xdotool', ['windowfocus', '--sync', id, 'key', key], { stdio: 'ignore', timeout: 3000 });
}

test('real Zenity review allows, denies and cancels on an isolated display', { skip: !zenity, timeout: 30000 }, async () => {
  const sha256 = createHash('sha256').update(await readFile(zenity)).digest('hex');
  const gate = { environment: { PATH: '/usr/bin:/bin', LANG: 'C', DISPLAY: process.env.DISPLAY, XAUTHORITY: process.env.XAUTHORITY }, async assertCurrent() {} };
  // The runner is the production execFile implementation. The gate and binary
  // inspection are fixtures because this is not a protected Fedora installation.
  const review = await createLinuxTrustedReview({ gate, inspect: async () => ({ path: zenity, sha256 }) });
  try {
    let decision = review.proposal({ proposal: { documentId: 'workspace.wav', revision: 1, channels: 2, sampleRate: 48000, duration: 5 }, ordinaryUid: 1000 });
    await answer('Nodevision recording proposal', 'Return'); assert.equal(await decision, true);
    decision = review.enrollment({ candidate: { name: 'Synthetic microphone', availability: 'needs-enrollment' } });
    await answer('Nodevision device enrollment', 'Return'); assert.equal(await decision, true);
    decision = review.acquisition({ description: { device: 'Synthetic microphone', operation: 'acquisition', channels: ['input-1', 'input-2'], sampleRate: 48000, maxFrames: 240000 } });
    await answer('Nodevision acquisition approval', 'Return'); assert.equal(await decision, true);
    decision = review.release({ destination: { documentId: 'workspace.wav', revision: 1 }, description: { device: 'Synthetic microphone' }, ordinaryUid: 1000 });
    await answer('Nodevision recording release', 'Return'); assert.equal(await decision, true);
    decision = review.enrollment({ candidate: { name: 'Synthetic microphone' } });
    await answer('Nodevision device enrollment', 'Escape'); assert.equal(await decision, false);
    const abort = new AbortController(); decision = review.acquisition({ description: {}, signal: abort.signal });
    await window('Nodevision acquisition approval'); abort.abort(); assert.equal(await decision, false);
  } finally { review.dispose(); }
});

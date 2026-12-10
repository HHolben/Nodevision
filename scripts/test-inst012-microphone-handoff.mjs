// Nodevision/scripts/test-inst012-microphone-handoff.mjs
// This test releases a disposable fake microphone WAV into the authenticated ordinary WAV editor.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile), temporary = await mkdtemp('/tmp/nv-inst012-mic-handoff-');
async function execute(script, extra) {
  try { return await run(process.execPath, [script], { env: { ...process.env, ...extra }, maxBuffer: 16 * 1024 * 1024 }); }
  catch (error) { if (error.stdout) process.stderr.write(error.stdout); if (error.stderr) process.stderr.write(error.stderr); throw error; }
}
try {
  const microphone = await execute('scripts/test-protected-microphone-ui.mjs', { NODEVISION_TEST_PACKAGED: '1', NODEVISION_UI_TEST_SECONDS: '1', NODEVISION_UI_TEST_RATE: '48000', NODEVISION_UI_TEST_CAPACITY: '1', NODEVISION_UI_TEST_MIXDOWN: '0', NODEVISION_UI_TEST_SPECTRAL_DIAGNOSTICS: '0', NV_MIC_TEST_HANDOFF_DIR: temporary });
  const released = join(temporary, 'released.wav'), wav = await readFile(released), hash = createHash('sha256').update(wav).digest('hex');
  const ordinary = await execute('scripts/test-wav-production-browser.mjs', { NV_WAV_RELEASED_FIXTURE: released, NV_WAV_RELEASED_MANIFEST: join(temporary, 'source-manifest.json') });
  const workspace = await execute('scripts/test-wav-rec7-workspace.mjs', { NV_WAV_RELEASED_FIXTURE: released });
  const line = ordinary.stdout.split('\n').find(value => value.startsWith('R1_WAV_PRODUCTION '));
  if (!line || !microphone.stdout.includes('NV_PROTECTED_MICROPHONE_UI ') || !workspace.stdout.includes('NV_WAV_REC7_WORKSPACE ') || !workspace.stdout.includes('fake microphone WAV reopens with the imported PCM')) throw Error('Protected microphone, ordinary WAV, and toolbar workspace workflows must complete.');
  const result = JSON.parse(line.slice('R1_WAV_PRODUCTION '.length));
  console.log('NV_INST012_MIC_HANDOFF ' + JSON.stringify({ media: 'Chromium fake microphone', sourceSha256: hash, importedDestinationSha256: result.importedHash, checks: result.checks, workspaceChecks: JSON.parse(workspace.stdout.split('\n').find(value => value.startsWith('NV_WAV_REC7_WORKSPACE ')).slice('NV_WAV_REC7_WORKSPACE '.length)).checks, physicalDevices: false, playback: 'muted' }));
} finally { await rm(temporary, { recursive: true, force: true }); }

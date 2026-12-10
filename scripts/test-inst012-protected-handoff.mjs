// Nodevision/scripts/test-inst012-protected-handoff.mjs
// This test moves a disposable fake-scope WAV and manifest through both packaged and ordinary application controls.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile), temporary = await mkdtemp('/tmp/nv-inst012-handoff-');
async function execute(script, extra) {
  try { return await run(process.execPath, [script], { env: { ...process.env, ...extra }, maxBuffer: 16 * 1024 * 1024 }); }
  catch (error) { if (error.stdout) process.stderr.write(error.stdout); if (error.stderr) process.stderr.write(error.stderr); throw error; }
}
try {
  const scope = await execute('scripts/test-protected-recording-ui.mjs', { NODEVISION_TEST_PACKAGED: '1', NODEVISION_TEST_FAKE_USB_OS_WORKER: '1', NV_SCOPE_TEST_HANDOFF_DIR: temporary });
  const wav = await readFile(join(temporary, 'released.wav')), manifest = JSON.parse(await readFile(join(temporary, 'source-manifest.json'), 'utf8'));
  const acquisition = JSON.parse(await readFile(join(temporary, 'source-acquisition.json'), 'utf8'));
  const hash = createHash('sha256').update(wav).digest('hex');
  if (manifest.wavSha256 !== hash || manifest.acquisitionId !== acquisition.id || acquisition.rawCodes?.length !== manifest.sourceFrames) throw Error('Released fake-scope acquisition and WAV do not match.');
  const ordinary = await execute('scripts/test-wav-production-browser.mjs', { NV_WAV_RELEASED_FIXTURE: join(temporary, 'released.wav'), NV_WAV_RELEASED_MANIFEST: join(temporary, 'source-manifest.json'), NV_WAV_RELEASED_NO_MANIFEST: '0' });
  const resultLine = ordinary.stdout.split('\n').find(line => line.startsWith('R1_WAV_PRODUCTION '));
  if (!resultLine || !scope.stdout.includes('NV_PROTECTED_RECORDING_UI ')) throw Error('Both application workflows must complete.');
  const result = JSON.parse(resultLine.slice('R1_WAV_PRODUCTION '.length));
  console.log('NV_INST012_HANDOFF ' + JSON.stringify({ media: 'fake Tek and simulated descriptor worker', sourceSha256: hash, acquisitionId: acquisition.id, importedDestinationSha256: result.importedHash, checks: result.checks, physicalDevices: false }));
} finally { await rm(temporary, { recursive: true, force: true }); }

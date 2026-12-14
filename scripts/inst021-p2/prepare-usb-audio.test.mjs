// Nodevision/scripts/inst021-p2/prepare-usb-audio.test.mjs
// Verify USB configuration generation is explicit and never overwrites existing data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
const execute = promisify(execFile), script = fileURLToPath(new URL('./prepare-usb-audio.mjs', import.meta.url));
test('USB configuration is generated only in a new directory', async () => {
  const temp = await mkdtemp('/tmp/nv-usb-policy-'), output = join(temp, 'result');
  try {
    const args = [script, output, '1234', 'abcd', 'TEST-1', 'USB1', '0', '456'];
    const env = { ...process.env }; delete env.NODE_TEST_CONTEXT;
    const { stdout, stderr } = await execute(process.execPath, args, { env }); assert.ok(stdout, `Missing generation report: ${stderr}`); assert.equal(JSON.parse(stdout).applied, false);
    assert.match(await readFile(join(output, 'usb-audio-alsa.conf'), 'utf8'), /card "USB1" device 0/);
    assert.match(await readFile(join(output, '70-nodevision-usb-audio.rules'), 'utf8'), /pcmC\*D0c/);
    await assert.rejects(execute(process.execPath, args));
    assert.match(await readFile(join(output, 'usb-audio-policy.json'), 'utf8'), /TEST-1/);
    await assert.rejects(execute(process.execPath, [script, join(temp, 'bad'), '1234', 'abcd', '*', 'USB1', '0', '456']));
  } finally { await rm(temp, { recursive: true, force: true }); }
});

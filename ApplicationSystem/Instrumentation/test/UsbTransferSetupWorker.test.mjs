// Real Python USBTMC worker over a disposable file descriptor; never a USB device.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, open, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createLinuxUsbTmcFdBackend } from '../LinuxUsbTmcFdBackend.mjs';

async function fixture(allowTransferSetup) {
  const directory = await mkdtemp('/tmp/nodevision-transfer-worker-'), path = join(directory, 'disposable');
  await writeFile(path, ''); const file = await open(path, 'r+');
  const backend = createLinuxUsbTmcFdBackend({ fd: file.fd, allowTransferSetup }); await backend.ready;
  return { backend, path, async dispose() { await backend.close(); await file.close(); await rm(directory, { recursive: true, force: true }); } };
}
const bytes = value => new TextEncoder().encode(`${value}\n`);

test('the real worker permits exactly the reviewed transfer-only writes only in setup mode', async () => {
  const readOnly = await fixture(false);
  try {
    await assert.rejects(readOnly.backend.write(bytes('DATA:SOURCE CH1')), /unauthorized/i);
    assert.equal(await readFile(readOnly.path, 'utf8'), '');
    for (const query of ['DATA:START?', 'DATA:STOP?', 'DATA:ENCDG?', 'WFMOUTPRE:RECORDLENGTH?']) await readOnly.backend.write(bytes(query));
    assert.equal(await readFile(readOnly.path, 'utf8'), 'DATA:START?\nDATA:STOP?\nDATA:ENCDG?\nWFMOUTPRE:RECORDLENGTH?\n');
  } finally { await readOnly.dispose(); }
  const setup = await fixture(true);
  try {
    for (const command of ['DATA:SOURCE CH1', 'DATA:ENCDG RIBINARY', 'DATA:START 1', 'DATA:STOP 100000']) await setup.backend.write(bytes(command));
    for (const command of ['DATA:SOURCE CH2', 'DATA:ENCDG ASCII', 'DATA:START 2', 'DATA:STOP 100001', 'ACQUIRE:STATE 1', '*RST']) await assert.rejects(setup.backend.write(bytes(command)), /unauthorized/i);
    assert.equal(await readFile(setup.path, 'utf8'), 'DATA:SOURCE CH1\nDATA:ENCDG RIBINARY\nDATA:START 1\nDATA:STOP 100000\n');
  } finally { await setup.dispose(); }
});

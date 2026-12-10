// Nodevision/scripts/r1/rasterTemporaryCleanup.test.mjs
// A failed raster fixture must leave no workspace outside its caller's temporary directory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('failed raster fixture removes its own TMPDIR workspace', () => {
  const parent = mkdtempSync(path.join(tmpdir(), 'nodevision-raster-cleanup-test-'));
  try {
    const fake = path.join(parent, 'convert');
    writeFileSync(fake, '#!/bin/sh\nexit 1\n', { mode: 0o700 });
    const script = fileURLToPath(new URL('../test-raster-large-browser.mjs', import.meta.url));
    const result = spawnSync(process.execPath, [script], { env: { ...process.env, PATH: parent, TMPDIR: parent }, encoding: 'utf8', timeout: 10000 });
    assert.equal(result.status, 1);
    assert.deepEqual(readdirSync(parent), ['convert']);
  } finally { rmSync(parent, { recursive: true, force: true }); }
});

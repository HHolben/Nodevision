import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { readIoTPage, writeIoTPage } from './IoTPageSource.mjs';

test('webpage resources round trip with collision-safe C++ raw strings', () => {
  const firmware = '#include <Arduino.h>\n// keep handwritten code\nvoid setup() {}\n';
  const page = '<p>Unicode °C )NV0" )NV1"</p>\n<script>window.x="*/"</script>\n// @nodevision-iot-page main\n';
  const written = writeIoTPage(firmware, page);
  assert.ok(written.startsWith(firmware));
  assert.match(written, /R"NV2\(/);
  assert.deepEqual(readIoTPage(written), { present:true, html:page });
  assert.equal(writeIoTPage(written, page), written);
  assert.equal(readIoTPage(writeIoTPage(written, '<h1>next</h1>')).html, '<h1>next</h1>');
});

test('malformed and duplicated source regions are never overwritten', () => {
  const valid = writeIoTPage('int x;\n', '<p>one</p>');
  for (const source of ['// @nodevision-iot-page main\ninvalid', valid + valid, valid.replace(')NV0";', ')NV9";')]) {
    assert.throws(() => readIoTPage(source));
    assert.throws(() => writeIoTPage(source, '<p>new</p>'));
  }
  assert.throws(() => writeIoTPage('', '\0'));
});

test('a generated raw-string resource is valid C++11 source', t => {
  if (spawnSync('g++', ['--version']).error?.code === 'ENOENT') return t.skip('g++ is unavailable');
  const dir = mkdtempSync(join(tmpdir(), 'nv-iot-cpp-'));
  try {
    const file = join(dir, 'resource.cpp');
    const page = '<p>"quotes" \\ Unicode °C )NV0"</p>\n<script>if (1 < 2) { /* test */ }</script>';
    writeFileSync(file, writeIoTPage('int main() { return 0; }\n', page));
    const result = spawnSync('g++', ['-std=c++11', '-fsyntax-only', file], { encoding:'utf8' });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
  } finally { rmSync(dir, { recursive:true, force:true }); }
});

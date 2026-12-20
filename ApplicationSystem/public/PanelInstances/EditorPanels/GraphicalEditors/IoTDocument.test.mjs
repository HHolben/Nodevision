import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyIoTDocument, readIoTDocument, validateIoTDocument, writeIoTDocument } from './IoTDocument.mjs';
import { writeIoTPage, readIoTPage } from './IoTPageSource.mjs';

const model = () => ({ version: 1, board: 'esp32-dev-module', pins: [{ name: 'statusLED', gpio: 18, direction: 'output' }] });

test('metadata round trips while handwritten and unsupported source remains opaque', () => {
  const source = '#include <Thing.h>\r\n// handwritten\r\ntemplate <typename T> T f(T x) { return x; }\r\n';
  const written = writeIoTDocument(source, model());
  assert.ok(written.startsWith(source));
  assert.deepEqual(readIoTDocument(written).model, model());
  assert.equal(writeIoTDocument(written, model()), written);
  const changed = model(); changed.pins[0].gpio = 19;
  const updated = writeIoTDocument(written, changed);
  assert.ok(updated.startsWith(source));
  assert.ok(!updated.replaceAll('\r\n', '').includes('\n'));
  assert.equal(readIoTDocument(updated).model.pins[0].gpio, 19);
});

test('unmodified arbitrary source is never rewritten on read', () => {
  for (const source of ['', 'void setup() {}', '// comments\nconst char *s = "*/";\n']) {
    assert.deepEqual(readIoTDocument(source), { model: emptyIoTDocument(), present: false });
  }
});

test('carriage-return line endings remain intact when metadata is added or updated', () => {
  const original = '// original\rvoid setup() {}\r';
  const written = writeIoTDocument(original, model());
  assert.ok(written.startsWith(original));
  assert.ok(!written.includes('\n'));
  const changed = model(); changed.pins[0].gpio = 19;
  const updated = writeIoTDocument(written, changed);
  assert.ok(updated.startsWith(original));
  assert.ok(!updated.includes('\n'));
  assert.equal(readIoTDocument(updated).model.pins[0].gpio, 19);
});

test('malformed, unknown, or duplicated metadata cannot be overwritten', () => {
  const valid = writeIoTDocument('', model());
  for (const source of ['// @nodevision-iot-v2 e30=\n', '// @nodevision-iot-v1 !!!\n', valid + valid, '// @nodevision-iot-v1 e30=\n']) {
    assert.throws(() => readIoTDocument(source));
    assert.throws(() => writeIoTDocument(source, model()));
  }
});

test('board pin assignments reject invalid capabilities, duplicates and extra fields', () => {
  const inputOnly = model(); inputOnly.pins[0].gpio = 34;
  assert.throws(() => validateIoTDocument(inputOnly), /input-only/);
  inputOnly.pins[0].direction = 'input'; validateIoTDocument(inputOnly);
  const duplicate = model(); duplicate.pins.push({ name: 'other', gpio: 18, direction: 'input' });
  assert.throws(() => validateIoTDocument(duplicate), /unique/);
  const unknown = model(); unknown.password = 'secret';
  assert.throws(() => validateIoTDocument(unknown), /Unsupported/);
  const reserved = model(); reserved.pins[0].gpio = 6;
  assert.throws(() => validateIoTDocument(reserved), /not available/);
});

test('webpage contents cannot impersonate hardware metadata', () => {
  const fake = '// @nodevision-iot-v1 e30=\n';
  const source = writeIoTPage('', fake);
  assert.equal(readIoTDocument(source).present, false);
  const updated = writeIoTDocument(source, model());
  assert.equal(readIoTPage(updated).html, fake);
  assert.deepEqual(readIoTDocument(updated).model, model());
  const changed = model(); changed.pins[0].gpio = 19;
  assert.equal(readIoTPage(writeIoTDocument(updated, changed)).html, fake);
});

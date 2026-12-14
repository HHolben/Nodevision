// Nodevision/scripts/inst021-p2/audio-rule.test.mjs
// Device-specific rule construction rejects wildcards and rule injection.
import test from 'node:test';
import assert from 'node:assert/strict';
import { usbCaptureRule } from './audio-rule.mjs';

test('a draft audio rule requires an exact USB serial and never changes the host', () => {
  const valid = { vendor: '1234', product: 'abcd', serial: 'SN.123-1' }, rule = usbCaptureRule(valid);
  assert.match(rule, /KERNEL=="pcmC\*D0c"/); assert.match(rule, /KERNEL=="controlC\*"/); assert.match(rule, /ATTRS\{serial\}=="SN\.123-1"/); assert.match(rule, /TAG-="uaccess"/);
  for (const change of [{ vendor: '123*' }, { product: 'ABCD' }, { serial: '' }, { serial: '*' }, { serial: 'x", MODE="0666' }, { serial: 'a\nb' }, { device: -1 }, { device: 32 }]) assert.throws(() => usbCaptureRule({ ...valid, ...change }));
});

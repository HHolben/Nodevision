import test from 'node:test';
import assert from 'node:assert/strict';
import { wavInstrumentStatus } from './WavInstrumentStatus.mjs';

const instrument = { id: 'usbtmc-123', origin: 'physical', availability: 'needs-enrollment', connection: 'connected' };
test('instrument status distinguishes detection, identification, enrollment and acquisition', () => {
  const detected = wavInstrumentStatus({ source: instrument, canIdentify: true });
  assert.match(detected, /Identify Instrument/);
  assert.match(detected, /acquisition is unavailable/);
  const identified = wavInstrumentStatus({ source: instrument, identified: { manufacturer: 'TEKTRONIX', model: 'DPO2004B' } });
  assert.match(identified, /TEKTRONIX DPO2004B/);
  assert.match(identified, /does not authorize acquisition/);
  assert.doesNotMatch(identified, /ready to acquire/i);
  assert.match(wavInstrumentStatus({ source: instrument, canEnroll: true }), /Review selected USB device/);
  assert.match(wavInstrumentStatus({ source: { ...instrument, connection: 'disconnected' } }), /disconnected/);
  assert.match(wavInstrumentStatus({ source: { ...instrument, availability: 'available' }, profile: {} }), /own review/);
  assert.match(wavInstrumentStatus({ source: { ...instrument, diagnostic: 'Device permissions do not allow read/write access.' } }), /permissions do not allow communication/);
  assert.equal(wavInstrumentStatus({ source: { id: 'generator', origin: 'simulated' } }), null);
});

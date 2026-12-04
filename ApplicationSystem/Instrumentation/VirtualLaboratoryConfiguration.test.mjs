// Nodevision/ApplicationSystem/Instrumentation/VirtualLaboratoryConfiguration.test.mjs
// Settings validation rejects executable, authority-bearing and unsupported fields.

import test from 'node:test';
import assert from 'node:assert/strict';
import { validateVirtualLaboratoryConfiguration } from './VirtualLaboratoryConfiguration.mjs';
const valid = () => ({ version: 1, generator: { waveform: 'sine', frequencyHz: 1000, amplitude: 2, amplitudeRepresentation: 'peak-to-peak', offsetVolts: 0, phaseDegrees: 0, dutyPercent: 50 }, scope: { instrument: 'virtual', channel: 'ch1', sampleRate: 102400, frames: 1024, trigger: 'immediate', thresholdVolts: 0, pretriggerPercent: 25, voltsPerDivision: 0 } });
test('valid settings round trip without authority and reject extra fields', () => {
  const original = valid(), saved = validateVirtualLaboratoryConfiguration(JSON.parse(JSON.stringify(original)));
  assert.deepEqual(saved, original); assert.ok(Object.isFrozen(saved.scope));
  for (const extra of [{ enabled: true }, { principal: 'admin' }, { '__proto__': null, code: 'alert(1)' }]) assert.throws(() => validateVirtualLaboratoryConfiguration({ ...original, ...extra }));
  assert.throws(() => validateVirtualLaboratoryConfiguration({ ...original, generator: { ...original.generator, frequencyHz: 1e300 } }));
  assert.throws(() => validateVirtualLaboratoryConfiguration({ ...original, scope: { ...original.scope, instrument: 'mock', trigger: 'rising' } }));
});

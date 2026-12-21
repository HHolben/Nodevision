import test from 'node:test';
import assert from 'node:assert/strict';
import { scopePreviewChannel } from './WavScopePreview.mjs';
import { channelPhysical } from '../../Common/Waveform/Channel.mjs';
import { timeAt } from '../../Common/Waveform/Timing.mjs';

const inspectionId = 'a'.repeat(48);
const metadata = { channel:'CH1', points:3, bytesPerPoint:2, format:'RI', byteOrder:'MSB', pointFormat:'Y', pointOffset:0, xIncrement:4e-9, xZero:-8e-9, xUnit:'s', yMultiplier:0.01, yOffset:10, yZero:0.5, yUnit:'V' };
const owner = { documentId:'test.wav', documentRevision:1 };
const result = { inspectionId, ...owner, metadata, identity: { model:'DPO2004B' }, raw:[-125, 0, 250] };
test('scope preview preserves voltage, sample count, ordering and sub-audio timing', () => {
  const channel = scopePreviewChannel(result, inspectionId, owner);
  assert.equal(channel.count, 3); assert.equal(channel.calibration.unit, 'V');
  assert.deepEqual([0,1,2].map(index => channelPhysical(channel, index)), [-0.85,0.4,2.9]);
  assert.equal(timeAt(channel.timing, 0), -8e-9); assert.equal(timeAt(channel.timing, 2), 0);
});
test('scope preview rejects mismatched inspection, malformed metadata and incomplete/nonfinite samples', () => {
  assert.throws(() => scopePreviewChannel(result, 'other', owner));
  assert.throws(() => scopePreviewChannel({ ...result, documentId:'other.wav' }, inspectionId, owner));
  assert.throws(() => scopePreviewChannel({ ...result, documentRevision:2 }, inspectionId, owner));
  assert.throws(() => scopePreviewChannel({ ...result, raw:[0,1] }, inspectionId, owner));
  assert.throws(() => scopePreviewChannel({ ...result, raw:[0,1,NaN] }, inspectionId, owner));
  assert.throws(() => scopePreviewChannel({ ...result, raw:[0,1,32768] }, inspectionId, owner));
  assert.throws(() => scopePreviewChannel({ ...result, metadata:{ ...metadata, channel:'CH2' } }, inspectionId, owner));
});

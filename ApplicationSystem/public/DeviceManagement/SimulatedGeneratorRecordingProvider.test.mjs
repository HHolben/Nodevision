import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulatedGeneratorRecordingProvider } from './SimulatedGeneratorRecordingProvider.mjs';
import { createRecordingSourceSelection } from '../PanelInstances/Common/Waveform/Wav/RecordingSourceSelection.mjs';
import { createReviewedRecordingController } from '../PanelInstances/Common/Waveform/Wav/ReviewedRecordingController.mjs';
import { createWavRecordingDocument } from '../PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { encodeWav } from '../PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { decodeWav } from '../PanelInstances/Common/Waveform/Wav/DecodeWav.mjs';
import { channelRaw } from '../PanelInstances/Common/Waveform/Channel.mjs';

test('a simulated generator monitor uses the DMS acquisition review without controlling an output', async () => {
  const generator = createSimulatedGeneratorRecordingProvider(), selection = createRecordingSourceSelection({ catalog: generator.catalog });
  const doc = createWavRecordingDocument({ id: 'generator.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(0)] }), diskRevision: 'initial' });
  let done; const finished = new Promise(resolve => { done = resolve; });
  const controller = createReviewedRecordingController(doc, { provider: generator.createProvider(), onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) done(update); } });
  try {
    const [choice] = generator.catalog.list(); assert.equal(choice.origin, 'simulated'); selection.select(choice.id);
    const settings = generator.configure({ sampleRate: 8000, duration: .016, destination: 0, mode: 'append', startFrame: 0, shape: 'sine', frequency: 100, amplitude: .5 }, selection.snapshot());
    const review = controller.prepare(settings); assert.equal(review.lifetime, 'once'); assert.equal(review.operation, 'acquisition');
    await controller.approve(); const result = await finished; assert.equal(result.state, 'review', result.reason); controller.apply();
    const decoded = decodeWav(doc.snapshot()); assert.equal(channelRaw(decoded.channels[0], 20), 16384);
  } finally { controller.dispose(); doc.dispose(); selection.dispose(); generator.dispose(); }
});

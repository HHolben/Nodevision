import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulatedRigolRecordingProvider } from './SimulatedRigolRecordingProvider.mjs';
import { createRecordingSourceSelection } from '../PanelInstances/Common/Waveform/Wav/RecordingSourceSelection.mjs';
import { createReviewedRecordingController } from '../PanelInstances/Common/Waveform/Wav/ReviewedRecordingController.mjs';
import { createWavRecordingDocument } from '../PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { encodeWav } from '../PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { decodeWav } from '../PanelInstances/Common/Waveform/Wav/DecodeWav.mjs';
import { channelRaw } from '../PanelInstances/Common/Waveform/Channel.mjs';

for (const model of ['DHO804', 'DHO814']) test(`simulated ${model} uses DMS, documented replies, and the shared reviewed WAV workflow`, async () => {
  const rigol = createSimulatedRigolRecordingProvider(), choice = rigol.catalog.list().find(item => item.name.includes(model));
  const selection = createRecordingSourceSelection({ catalog: rigol.catalog }), doc = createWavRecordingDocument({ id: 'simulated-rigol.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(0)] }), diskRevision: 'initial' });
  let done, metadata, samples = 0; const completed = new Promise(resolve => { done = resolve; });
  const controller = createReviewedRecordingController(doc, { provider: rigol.createProvider(choice), onSamples: batch => { samples += batch.channels[0].length; }, onMetadata: value => { metadata = value; },
    onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) done(update); } });
  try {
    assert.equal(choice.origin, 'simulated'); selection.select(choice.id); selection.selectChannels([2]);
    const settings = rigol.configure({ sampleRate: 8000, duration: .016, destination: 0, mode: 'append', startFrame: 0, unitsPerFullScale: 2, rateMode: 'preserve' }, selection.snapshot());
    const review = controller.prepare(settings); assert.deepEqual(review.channels, ['ch3']); assert.equal(review.lifetime, 'once'); assert.equal(samples, 0);
    await controller.approve(); const result = await completed; assert.equal(result.state, 'review', result.reason); assert.equal(samples, 128);
    assert.equal(metadata.instrumentIdentity.model, model); assert.equal(metadata.calibration.yIncrement, .02); assert.equal(metadata.sourceTimeOrigin, -.004);
    controller.apply(); assert.equal(doc.undo(), true); assert.equal(doc.redo(), true); let saved;
    await doc.save(async ({ bytes }) => { saved = bytes; return { diskRevision: 'saved' }; });
    const decoded = decodeWav(saved); assert.equal(channelRaw(decoded.channels[0], 20), 16384);
  } finally { controller.dispose(); doc.dispose(); selection.dispose(); rigol.dispose(); }
});

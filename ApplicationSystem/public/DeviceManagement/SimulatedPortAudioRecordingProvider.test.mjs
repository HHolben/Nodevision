import test from 'node:test';
import assert from 'node:assert/strict';
import { createSimulatedPortAudioRecordingProvider } from './SimulatedPortAudioRecordingProvider.mjs';
import { createRecordingSourceSelection } from '../PanelInstances/Common/Waveform/Wav/RecordingSourceSelection.mjs';
import { createReviewedRecordingController } from '../PanelInstances/Common/Waveform/Wav/ReviewedRecordingController.mjs';
import { createWavRecordingDocument } from '../PanelInstances/Common/Waveform/Wav/WavRecordingDocument.mjs';
import { encodeWav } from '../PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';
import { decodeWav } from '../PanelInstances/Common/Waveform/Wav/DecodeWav.mjs';
import { channelRaw } from '../PanelInstances/Common/Waveform/Channel.mjs';

test('DMS microphone uses the shared PortAudio worker protocol without opening audio', async () => {
  const mic = createSimulatedPortAudioRecordingProvider(), selection = createRecordingSourceSelection({ catalog: mic.catalog });
  const doc = createWavRecordingDocument({ id: 'synthetic-microphone.wav', bytes: encodeWav({ sampleRate: 8000, channels: [new Float32Array(0), new Float32Array(0)] }), diskRevision: 'initial' });
  let done, metadata, samples = 0; const completed = new Promise(resolve => { done = resolve; });
  const controller = createReviewedRecordingController(doc, { provider: mic.createProvider(), onChange: update => { if (update.state === 'review' || (update.state === 'idle' && update.reason)) done(update); },
    onSamples: batch => { samples += batch.channels[0].length; }, onMetadata: value => { metadata = value; } });
  try {
    const [choice] = mic.catalog.list(); assert.equal(choice.origin, 'simulated'); selection.select(choice.id); selection.selectChannels([0, 1]);
    const settings = mic.configure({ sampleRate: 8000, duration: .016, destination: 0, mode: 'append', startFrame: 0 }, selection.snapshot());
    controller.prepare(settings); controller.deny(); assert.equal(samples, 0); assert.equal(doc.format.frames, 0);
    const review = controller.prepare(settings); assert.equal(review.lifetime, 'once'); assert.equal(samples, 0);
    await controller.approve(); const result = await completed; assert.equal(result.state, 'review', result.reason);
    assert.equal(samples, 128); assert.equal(metadata.acquisition.origin, 'simulated'); assert.equal(metadata.acquisition.channels, 2);
    controller.apply(); assert.equal(doc.undo(), true); assert.equal(doc.redo(), true); let saved;
    await doc.save(async ({ bytes }) => { saved = bytes; return { diskRevision: 'saved' }; });
    const decoded = decodeWav(saved); assert.equal(channelRaw(decoded.channels[0], 20), 8192); assert.equal(channelRaw(decoded.channels[1], 0), 8192);
  } finally { controller.dispose(); doc.dispose(); selection.dispose(); mic.dispose(); }
});

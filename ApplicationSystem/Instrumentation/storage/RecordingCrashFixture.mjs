// Nodevision/ApplicationSystem/Instrumentation/storage/RecordingCrashFixture.mjs
// This disposable test subprocess pauses a recording transaction at a selected checkpoint for real-process crash testing. It accepts only the private directory and synthetic recording identity supplied by its parent test.
import { pathToFileURL } from 'node:url';
import { encodeWav } from '../../public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';

const [directory, id, expected, pause, modulePath] = process.argv.slice(2);
const { createProtectedRecordingStore } = await import(modulePath ? pathToFileURL(modulePath).href : './ProtectedRecordingStore.mjs');
const store = await createProtectedRecordingStore({ directory, onCheckpoint: async stage => {
  if (stage === pause) { setInterval(() => global.gc?.(), 10); process.send?.({ stage }); await new Promise(() => {}); }
} });
try {
  const bytes = encodeWav({ sampleRate: 8000, channels: [Float32Array.of(.5, -.25, .5)] });
  const result = await store.save({ id, bytes, expected: expected === 'null' ? null : expected });
  process.send?.({ result }, () => process.disconnect());
} catch (error) { process.send?.({ error: error.code || error.message }, () => process.disconnect()); }

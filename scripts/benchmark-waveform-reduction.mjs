// Nodevision/scripts/benchmark-waveform-reduction.mjs
// This benchmark measures exact calibrated waveform reductions over deterministic samples at representative source and display sizes.
import { performance } from 'node:perf_hooks';
import { createChannel } from '../ApplicationSystem/public/PanelInstances/Common/Waveform/Channel.mjs';
import { reduceWaveform } from '../ApplicationSystem/public/PanelInstances/Common/Waveform/Reduction.mjs';

const sizes = [100000, 1000000, 5000000];
const samples = [];
for (const count of sizes) {
  const data = new Int16Array(count);
  for (let i = 0; i < count; i++) data[i] = (i * 31 % 65536) - 32768;
  const channel = createChannel({ id: `source-${count}`, samples: data, ownership: 'transfer', timing: { rate: 48000 } });
  for (const buckets of [512, 1053]) {
    const durations = [];
    for (let i = 0; i < 7; i++) {
      const start = performance.now();
      const result = reduceWaveform(channel, { buckets });
      const elapsed = performance.now() - start;
      if (result.count !== buckets || result.range.end !== count || result.minimum[0] > result.maximum[0]) throw new Error('Invalid reduction');
      if (i >= 2) durations.push(elapsed);
    }
    samples.push({ count, buckets, durations });
  }
}
console.log(JSON.stringify({ node: process.version, samples }));

// Nodevision/ApplicationSystem/Instrumentation/test/GeneratedChannelProbe.js
// This test-only processor reports the uncoerced number of generated input channels and emits silence. It waits for input so startup latency is not mistaken for a channel mismatch.
class GeneratedChannelProbe extends AudioWorkletProcessor {
  process(inputs, outputs) {
    for (const output of outputs) for (const channel of output) channel.fill(0);
    if (inputs[0]?.length && inputs[0][0]?.length) { this.port.postMessage({ channels: inputs[0].length }); return false; }
    return true;
  }
}
registerProcessor('nodevision-generated-channel-probe', GeneratedChannelProbe);

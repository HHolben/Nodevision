// Nodevision/ApplicationSystem/public/DeviceManagement/MicrophonePcmWorklet.js
// This processor forwards bounded input quanta and produces silence to prevent microphone monitoring.

class NodevisionMicrophonePcmProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.channels = options.processorOptions.channels;
    this.maxFrames = options.processorOptions.maxFrames;
    this.frames = 0;
    this.sequence = 0;
    this.lastFrame = null;
    this.started = false;
    this.stopped = false;
    this.port.onmessage = event => {
      if (event.data?.type === 'start' && !this.stopped) this.started = true;
      if (event.data?.type === 'stop') this.stopped = true;
    };
  }
  process(inputs, outputs) {
    for (const output of outputs) for (const channel of output) channel.fill(0);
    if (this.stopped) return false;
    if (!this.started) return true;
    const input = inputs[0];
    if (!input || input.length !== this.channels || !input[0]?.length || input.some(channel => channel.length !== input[0].length)) {
      this.port.postMessage({ type: 'error', actualChannels: input?.length || 0, message: `Microphone channel count changed or input was lost: expected ${this.channels}, received ${input?.length || 0}` });
      return false;
    }
    if (this.lastFrame !== null && currentFrame !== this.lastFrame) {
      this.port.postMessage({ type: 'error', message: `Microphone audio processing discontinuity: expected frame ${this.lastFrame}, received ${currentFrame}` });
      return false;
    }
    this.lastFrame = currentFrame + input[0].length;
    const count = Math.min(input[0].length, this.maxFrames - this.frames);
    const channels = input.map(channel => channel.slice(0, count));
    this.port.postMessage({ type: 'batch', sequence: this.sequence++, startFrame: this.frames, channels }, channels.map(channel => channel.buffer));
    this.frames += count;
    if (this.frames === this.maxFrames) { this.stopped = true; return false; }
    return true;
  }
}
registerProcessor('nodevision-microphone-pcm', NodevisionMicrophonePcmProcessor);

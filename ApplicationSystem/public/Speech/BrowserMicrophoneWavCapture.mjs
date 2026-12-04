// Nodevision/ApplicationSystem/public/Speech/BrowserMicrophoneWavCapture.mjs
// This module captures user-initiated microphone audio in the browser and encodes it as mono 16-bit PCM WAV.

import { encodeWav } from '../PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';

function audioContextCtor(target = globalThis.window || globalThis) {
  return target.AudioContext || target.webkitAudioContext || null;
}

function flattenChunks(chunks) {
  const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const samples = new Float32Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    samples.set(chunk, offset);
    offset += chunk.length;
  }
  return samples;
}

export function encodePcm16Wav(samples, sampleRate) {
  return new Blob([encodeWav({ channels: [samples], sampleRate })], { type: "audio/wav" });
}

export class BrowserMicrophoneWavCapture {
  constructor(target = globalThis.window || globalThis) {
    this.target = target;
    this.stream = null;
    this.context = null;
    this.source = null;
    this.processor = null;
    this.chunks = [];
    this.startedAt = 0;
    this.snapshotStartedAt = 0;
  }

  async start() {
    const AudioContextCtor = audioContextCtor(this.target);
    const mediaDevices = this.target.navigator?.mediaDevices;
    if (!AudioContextCtor || !mediaDevices?.getUserMedia) throw new Error("Microphone capture is not available in this browser.");
    this.stopTracks();
    this.chunks = [];
    this.stream = await mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
    this.context = new AudioContextCtor();
    await this.context.resume?.();
    this.source = this.context.createMediaStreamSource(this.stream);
    this.processor = this.context.createScriptProcessor(4096, 1, 1);
    this.processor.onaudioprocess = (event) => {
      const input = event.inputBuffer.getChannelData(0);
      this.chunks.push(new Float32Array(input));
    };
    this.source.connect(this.processor);
    this.processor.connect(this.context.destination);
    this.startedAt = Date.now();
    this.snapshotStartedAt = this.startedAt;
    return { ok: true, sampleRate: this.context.sampleRate };
  }

  snapshot({ clear = false } = {}) {
    const chunks = this.chunks.slice();
    const sampleRate = this.context?.sampleRate || 16000;
    const durationMs = this.snapshotStartedAt ? Date.now() - this.snapshotStartedAt : 0;
    const blob = encodePcm16Wav(flattenChunks(chunks), sampleRate);
    if (clear) {
      this.chunks = [];
      this.snapshotStartedAt = Date.now();
    }
    return { blob, durationMs, sampleRate };
  }

  async stop() {
    try { return this.snapshot(); }
    finally {
      this.disconnect();
      const closePromise = this.context?.close?.();
      if (closePromise?.catch) await closePromise.catch(() => {});
      this.stopTracks();
      this.context = null;
      this.stream = null;
      this.chunks = [];
      this.startedAt = 0;
      this.snapshotStartedAt = 0;
    }
  }

  disconnect() {
    this.processor?.disconnect?.();
    this.source?.disconnect?.();
    if (this.processor) this.processor.onaudioprocess = null;
    this.processor = null;
    this.source = null;
  }

  stopTracks() {
    this.stream?.getTracks?.().forEach((track) => track.stop?.());
  }
}

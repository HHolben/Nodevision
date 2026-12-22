// Shared time-domain playback bounds. This does not open an output or alter samples.
export function resolveSignalPlaybackRegion({ mode, duration, selection, start, end }) {
  const value = mode === 'selection' ? selection : mode === 'custom' ? { start:Number(start), end:Number(end) } : mode === 'entire' ? { start:0, end:duration } : null;
  if (!value || !Number.isFinite(duration) || duration <= 0 || !Number.isFinite(value.start) || !Number.isFinite(value.end) || value.start < 0 || value.end > duration + 1e-9 || value.start >= value.end) throw Error(mode === 'selection' ? 'Shift-drag a non-empty waveform selection first.' : 'Choose a valid interval inside the WAV.');
  return { start:value.start, end:Math.min(value.end, duration) };
}

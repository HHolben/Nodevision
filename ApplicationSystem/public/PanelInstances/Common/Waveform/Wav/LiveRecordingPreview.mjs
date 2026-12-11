// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/LiveRecordingPreview.mjs
// This display-only min/max envelope leaves full-resolution samples in the acquisition session.
export function createLiveRecordingPreview(document, { canvas = document.getElementById('live-waveform'), info = document.getElementById('live-waveform-info') } = {}) {
  const ctx = canvas.getContext('2d');
  let bins, peaks, energy, zeroRuns, longestZeroRuns, maxFrames, rate, frames, voltageScale, timer, generation = 0;
  function render() {
    timer = null; if (!bins) return;
    const width = canvas.width, height = canvas.height, lane = height / bins.length;
    ctx.clearRect(0, 0, width, height); ctx.strokeStyle = '#2365a0'; ctx.beginPath();
    bins.forEach((channel, index) => {
      const middle = lane * (index + 0.5);
      for (let x = 0; x < width; x++) if (channel.low[x] !== Infinity) {
        ctx.moveTo(x, middle - Math.min(1, channel.high[x]) * lane * 0.45);
        ctx.lineTo(x, middle - Math.max(-1, channel.low[x]) * lane * 0.45);
      }
    });
    ctx.stroke();
    info.textContent = `${frames} samples/channel · ${(frames / rate).toFixed(2)} s · ${peaks.map((peak, i) => `channel ${i + 1} peak ${peak.toFixed(3)}${peak === 0 ? ' (exact silence)' : peak >= 32767 / 32768 ? ' (full scale; possible clipping)' : ''}, RMS ${Math.sqrt(energy[i] / frames).toFixed(3)}${voltageScale ? `, calibrated peak ${(peak * voltageScale).toFixed(3)} V` : ''}, longest exact-zero run ${(longestZeroRuns[i] / rate * 1000).toFixed(2)} ms`).join(' · ')}`;
  }
  function clear(token) { if (token !== undefined && token !== generation) return; generation++; clearTimeout(timer); timer = null; bins = peaks = energy = zeroRuns = longestZeroRuns = null; frames = 0; ctx.clearRect(0, 0, canvas.width, canvas.height); info.textContent = 'No live acquisition.'; }
  return Object.freeze({
    start({ channels, sampleRate, maxFrames: capacity, unitsPerFullScale }) {
      clear(); rate = sampleRate; maxFrames = capacity; frames = 0; voltageScale = Number.isFinite(unitsPerFullScale) && unitsPerFullScale > 0 ? unitsPerFullScale : undefined;
      bins = Array.from({ length: channels }, () => ({ low: new Float32Array(canvas.width).fill(Infinity), high: new Float32Array(canvas.width).fill(-Infinity) }));
      peaks = Array(channels).fill(0); energy = Array(channels).fill(0); zeroRuns = Array(channels).fill(0); longestZeroRuns = Array(channels).fill(0); info.textContent = 'Waiting for samples.'; return generation;
    },
    append(batch, token) {
      if (!bins || token !== generation || batch.channels.length !== bins.length || batch.startFrame !== frames) return;
      const count = batch.channels[0].length;
      for (let c = 0; c < bins.length; c++) for (let i = 0; i < count; i++) {
        const value = batch.channels[c][i], x = Math.min(canvas.width - 1, Math.floor((frames + i) * canvas.width / maxFrames));
        bins[c].low[x] = Math.min(bins[c].low[x], value); bins[c].high[x] = Math.max(bins[c].high[x], value); peaks[c] = Math.max(peaks[c], Math.abs(value)); energy[c] += value * value;
        zeroRuns[c] = value === 0 ? zeroRuns[c] + 1 : 0; longestZeroRuns[c] = Math.max(longestZeroRuns[c], zeroRuns[c]);
      }
      frames += count; if (!timer) timer = setTimeout(render, 100);
    },
    clear
  });
}

// Nodevision/ApplicationSystem/Instrumentation/client/WavDocumentDisplay.mjs
// This module draws the protected WAV waveform and its current caret.
import { inspectPcm16RecordingFile } from '../../public/PanelInstances/Common/Waveform/Wav/Pcm16RecordingWriter.mjs';
export function drawWavDocument(document, wav) {
  const el = id => document.getElementById(id);
  const canvas = el('waveform'), context = canvas.getContext('2d'), format = inspectPcm16RecordingFile(wav.snapshot());
  canvas.height = Math.max(120, format.channels * 72); canvas.style.height = `${canvas.height}px`; canvas.setAttribute('aria-label', `WAV waveform: ${format.channels} channels. Click to set the caret.`);
  context.clearRect(0, 0, canvas.width, canvas.height); const lane = canvas.height / format.channels;
  for (let channel = 0; channel < format.channels; channel++) {
    const middle = (channel + .5) * lane, half = lane / 2;
    context.strokeStyle = '#2365a0'; context.beginPath();
    for (let x = 0; x < canvas.width; x++) {
      const first = Math.floor(x * format.frames / canvas.width), last = Math.floor((x + 1) * format.frames / canvas.width);
      let low = 0, high = 0;
      for (let i = first; i < last; i++) { const sample = format.view.getInt16(format.data.start + i * format.align + channel * 2, true) / 32768; low = Math.min(low, sample); high = Math.max(high, sample); }
      context.moveTo(x, middle - high * half); context.lineTo(x, middle - low * half);
    }
    context.stroke(); context.fillStyle = '#222'; context.font = '12px sans-serif'; context.fillText(`Channel ${channel + 1}`, 5, channel * lane + 13);
  }
  context.strokeStyle = '#a33320'; context.beginPath(); const cursor = format.frames ? wav.caret / format.frames * canvas.width : 0; context.moveTo(cursor, 0); context.lineTo(cursor, canvas.height); context.stroke();
  el('caret-frame').max = String(format.frames); el('caret-frame').value = String(wav.caret);
  el('document-info').textContent = `${format.channels} channel(s), ${format.rate} Hz, ${format.frames} frames${wav.isDirty ? ' · edited' : ''}`;
}

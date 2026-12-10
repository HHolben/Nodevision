// Nodevision/ApplicationSystem/Instrumentation/client/WavCaretControls.mjs
// This module binds the protected WAV caret to its numeric control and waveform.
export function createWavCaretControls({ document, getWav, blocked, waveform, run }) {
  const el = id => document.getElementById(id);
  function setCaret(frame) {
    if (blocked()) throw Error('Finish or discard the current recording first.');
    getWav().setCaret(frame); waveform();
  }
  el('caret-frame').addEventListener('change', run(() => { try { setCaret(Number(el('caret-frame').value)); } catch (error) { waveform(); throw error; } }));
  el('waveform').addEventListener('click', run(event => { const bounds = el('waveform').getBoundingClientRect(); if (bounds.width > 0) setCaret(Math.round(Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) * getWav().format.frames)); }));
}

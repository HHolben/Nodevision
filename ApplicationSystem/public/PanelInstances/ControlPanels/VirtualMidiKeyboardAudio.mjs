// Nodevision/ApplicationSystem/public/PanelInstances/ControlPanels/VirtualMidiKeyboardAudio.mjs
// This module provides the virtual MIDI keyboard’s temporary oscillator preview and owns its shared Web Audio output. It keeps sound generation separate from keyboard layout and input handling.

let audioContext = null;
let masterGain = null;

function midiFrequency(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function ensureAudio() {
  if (audioContext) return audioContext;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) throw new Error("Web Audio is not available.");
  audioContext = new Ctx();
  masterGain = audioContext.createGain();
  masterGain.gain.value = 0.18;
  masterGain.connect(audioContext.destination);
  return audioContext;
}

export function playMidi(midi) {
  try {
    const ctx = ensureAudio();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = midiFrequency(midi);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.8, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.48);
  } catch (err) {
    console.warn("Virtual MIDI keyboard playback failed:", err);
  }
}

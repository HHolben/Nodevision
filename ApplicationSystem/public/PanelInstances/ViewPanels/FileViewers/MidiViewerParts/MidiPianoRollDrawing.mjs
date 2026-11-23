// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/MidiViewerParts/MidiPianoRollDrawing.mjs
// This module draws the bounded piano-roll canvas for the selected MIDI tracks and zoom.
import { midiToName } from "./MidiViewerParsing.mjs";

export function drawPianoRoll({ notes, trackSelect, stats, canvas, zoom, division, colors, playhead }) {
    const selection = trackSelect.value;
    const selectedNotes = selection === "all"
      ? notes
      : notes.filter((n) => String(n.track) === selection);

    if (!selectedNotes.length) {
      stats.textContent = "No notes for selection.";
      canvas.width = 1;
      canvas.height = 1;
      return;
    }

    let minMidi = 127;
    let maxMidi = 0;
    let maxTick = 0;
    for (const n of selectedNotes) {
      const midi = Number(n.midi);
      const start = Number(n.startTick) || 0;
      const dur = Number(n.durationTicks) || 1;
      if (Number.isFinite(midi)) {
        minMidi = Math.min(minMidi, midi);
        maxMidi = Math.max(maxMidi, midi);
      }
      maxTick = Math.max(maxTick, start + dur);
    }

    const pxPerBeat = Number(zoom.value) || 40;
    const pxPerTick = Math.min(pxPerBeat / division, 16340 / Math.max(1, maxTick));
    const noteHeight = 6;
    const padding = 20;

    const pitchSpan = Math.max(1, (maxMidi - minMidi + 1));
    const width = Math.max(600, Math.ceil(maxTick * pxPerTick) + padding * 2);
    const height = Math.max(160, pitchSpan * noteHeight + padding * 2);
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, width, height);

    // Grid: beats + octaves.
    ctx.save();
    ctx.translate(padding, padding);
    const innerW = width - padding * 2;
    const innerH = height - padding * 2;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, innerW, innerH);

    // Beat lines.
    const beatTicks = Math.max(division, Math.ceil(maxTick / 2000 / division) * division);
    ctx.strokeStyle = "#e6e6e6";
    ctx.lineWidth = 1;
    for (let t = 0; t <= maxTick; t += beatTicks) {
      const x = t * pxPerTick;
      if (x > innerW) break;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, innerH);
      ctx.stroke();
    }

    // Octave lines.
    ctx.strokeStyle = "#f0f0f0";
    for (let midi = minMidi; midi <= maxMidi; midi += 12) {
      const y = (maxMidi - midi) * noteHeight;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(innerW, y);
      ctx.stroke();
    }

    // Notes.
    for (const n of selectedNotes) {
      const midi = Number(n.midi);
      if (!Number.isFinite(midi)) continue;
      const start = Number(n.startTick) || 0;
      const dur = Math.max(1, Number(n.durationTicks) || 1);
      const x = start * pxPerTick;
      const w = Math.max(1, dur * pxPerTick);
      const y = (maxMidi - midi) * noteHeight;
      const track = Number(n.track) || 0;

      ctx.fillStyle = colors[track % colors.length];
      ctx.fillRect(x, y, w, noteHeight - 1);
    }

    // Axis labels.
    ctx.fillStyle = "#666";
    ctx.font = "11px monospace";
    for (let midi = minMidi; midi <= maxMidi; midi += 12) {
      const y = (maxMidi - midi) * noteHeight;
      ctx.fillText(midiToName(midi), 4, y + 10);
    }

    ctx.restore();
    const compressed = maxTick * (pxPerBeat / division) > 16340;
    stats.textContent = `Rendering ${selectedNotes.length} notes.${compressed ? " Time axis compressed to fit the canvas." : ""}`;

    // Make playhead match canvas height.
    playhead.style.height = `${height}px`;
    playhead.style.display = "none";
    return pxPerTick;
}

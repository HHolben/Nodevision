// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/MidiViewerParts/MidiPianoRoll.mjs
// This module builds the MIDI piano-roll controls, hit testing, and viewer-specific playback cursor.
import { midiToName } from "./MidiViewerParsing.mjs";
import { drawPianoRoll } from "./MidiPianoRollDrawing.mjs";
import { updateToolbarState } from "/panels/createToolbar.mjs";

export function renderPianoRoll(noteRanges, container, playheads) {
  const notes = Array.isArray(noteRanges?.notes) ? noteRanges.notes : [];
  const division = Number(noteRanges?.division) || 480;

  const wrapper = document.createElement("div");
  wrapper.style.marginTop = "1em";
  wrapper.style.border = "1px solid #ddd";
  wrapper.style.padding = "10px";
  wrapper.style.background = "#fff";
  wrapper.innerHTML = "<h3>Piano Roll (accurate)</h3>";
  container.appendChild(wrapper);

  if (!notes.length) {
    wrapper.insertAdjacentHTML("beforeend", "<p>This MIDI document has no notes yet. Open it in the graphical editor to add one.</p>");
    return;
  }

  const countsByTrack = new Map();
  for (const n of notes) {
    const t = Number(n.track) || 0;
    countsByTrack.set(t, (countsByTrack.get(t) || 0) + 1);
  }

  const trackIds = Array.from(countsByTrack.keys()).sort((a, b) => a - b);
  const defaultTrack = trackIds.reduce((best, t) => {
    const count = countsByTrack.get(t) || 0;
    return count > (countsByTrack.get(best) || 0) ? t : best;
  }, trackIds[0]);

  const controls = document.createElement("div");
  controls.style.cssText = "display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:6px 0 10px 0;";
  wrapper.appendChild(controls);

  const trackLabel = document.createElement("label");
  trackLabel.textContent = "Track:";
  trackLabel.style.cssText = "font:12px monospace;color:#333;";
  controls.appendChild(trackLabel);

  const trackSelect = document.createElement("select");
  trackSelect.style.cssText = "font:12px monospace;";
  const allOpt = document.createElement("option");
  allOpt.value = "all";
  allOpt.textContent = `All (${notes.length})`;
  trackSelect.appendChild(allOpt);
  for (const t of trackIds) {
    const opt = document.createElement("option");
    opt.value = String(t);
    opt.textContent = `Track ${t} (${countsByTrack.get(t)})`;
    trackSelect.appendChild(opt);
  }
  trackSelect.value = String(defaultTrack);
  controls.appendChild(trackSelect);

  const zoomLabel = document.createElement("label");
  zoomLabel.textContent = "Zoom:";
  zoomLabel.style.cssText = "font:12px monospace;color:#333;margin-left:6px;";
  controls.appendChild(zoomLabel);

  const zoom = document.createElement("input");
  zoom.type = "range";
  zoom.min = "5";
  zoom.max = "200";
  zoom.value = "40";
  zoom.style.width = "200px";
  controls.appendChild(zoom);

  const stats = document.createElement("div");
  stats.style.cssText = "font:12px monospace;color:#666;";
  controls.appendChild(stats);

  const scroller = document.createElement("div");
  scroller.style.cssText = "border:1px solid #eee;max-height:520px;overflow:auto;background:#fafafa;";
  scroller.style.position = "relative";
  wrapper.appendChild(scroller);

  const canvas = document.createElement("canvas");
  canvas.style.display = "block";
  scroller.appendChild(canvas);

  const playhead = document.createElement("div");
  playhead.style.cssText = "position:absolute;top:0;bottom:0;width:2px;background:#ff1744;opacity:0.8;pointer-events:none;display:none;";
  scroller.appendChild(playhead);

  const tooltip = document.createElement("div");
  tooltip.style.cssText = "position:absolute;pointer-events:none;display:none;padding:6px 8px;background:rgba(0,0,0,0.85);color:#fff;border-radius:6px;font:12px monospace;z-index:5;";
  wrapper.style.position = "relative";
  wrapper.appendChild(tooltip);

  const colors = [
    "#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd",
    "#8c564b", "#e377c2", "#7f7f7f", "#bcbd22", "#17becf",
  ];

  let currentPxPerTick = 40 / division;
  const draw = () => {
    const scale = drawPianoRoll({ notes, trackSelect, stats, canvas, zoom, division, colors, playhead });
    if (scale !== undefined) currentPxPerTick = scale;
  };

  const syncPlayhead = (tick, isActive = false) => {
    if (!isActive) {
      playhead.style.display = "none";
      return;
    }
    const pxPerBeat = Number(zoom.value) || 40;
    const pxPerTick = currentPxPerTick;
    const padding = 20;
    const x = padding + Math.max(0, tick) * pxPerTick;
    playhead.style.display = "block";
    playhead.style.transform = `translateX(${x}px)`;
  };

  const hitTest = (evt) => {
    const rect = canvas.getBoundingClientRect();
    const x = evt.clientX - rect.left;
    const y = evt.clientY - rect.top;
    const selection = trackSelect.value;
    const selectedNotes = selection === "all"
      ? notes
      : notes.filter((n) => String(n.track) === selection);
    if (!selectedNotes.length) return null;

    const pxPerBeat = Number(zoom.value) || 40;
    const pxPerTick = currentPxPerTick;
    const noteHeight = 6;
    const padding = 20;

    // Recompute bounds for current selection (cheap enough for hover).
    let minMidi = 127;
    let maxMidi = 0;
    for (const n of selectedNotes) {
      const midi = Number(n.midi);
      if (!Number.isFinite(midi)) continue;
      minMidi = Math.min(minMidi, midi);
      maxMidi = Math.max(maxMidi, midi);
    }

    const localX = x - padding;
    const localY = y - padding;
    if (localX < 0 || localY < 0) return null;

    const tick = localX / pxPerTick;
    const midiAtY = maxMidi - Math.floor(localY / noteHeight);

    // Find a note rectangle under cursor (linear scan; OK for hover with early exit).
    for (let i = 0; i < selectedNotes.length; i += 1) {
      const n = selectedNotes[i];
      const midi = Number(n.midi);
      const start = Number(n.startTick) || 0;
      const dur = Math.max(1, Number(n.durationTicks) || 1);
      if (midi !== midiAtY) continue;
      if (tick >= start && tick <= start + dur) return n;
    }
    return null;
  };

  canvas.addEventListener("mousemove", (evt) => {
    const hit = hitTest(evt);
    if (!hit) {
      tooltip.style.display = "none";
      return;
    }

    const rect = canvas.getBoundingClientRect();
    tooltip.style.left = `${evt.clientX - rect.left + 12}px`;
    tooltip.style.top = `${evt.clientY - rect.top + 12}px`;
    tooltip.style.display = "block";
    tooltip.textContent = `Track ${hit.track} ch${hit.channel} ${midiToName(hit.midi)} start=${hit.startTick} dur=${hit.durationTicks}`;
  });
  canvas.addEventListener("mouseleave", () => {
    tooltip.style.display = "none";
  });

  trackSelect.addEventListener("change", draw);
  zoom.addEventListener("input", draw);

  // Initial draw.
  // Default selection tries to match common "main" track behavior (avoid meta-only tracks).
  draw();

  playheads.pianoRoll = syncPlayhead;

  return {
    getSelectedTrack: () => trackSelect.value,
    getTempo: () => {
      const bpm = Number(window.NodevisionState?.midiTempoBpm) || 120;
      return Math.max(20, Math.min(400, bpm));
    },
    setTempo: (bpm) => {
      const next = Math.max(20, Math.min(400, Number(bpm) || 120));
      window.NodevisionState = window.NodevisionState || {};
      window.NodevisionState.midiTempoBpm = next;
      updateToolbarState({ midiTempoBpm: next });
    },
    onSelectionChanged: (fn) => {
      trackSelect.addEventListener("change", () => fn?.(trackSelect.value));
    },
  };
}


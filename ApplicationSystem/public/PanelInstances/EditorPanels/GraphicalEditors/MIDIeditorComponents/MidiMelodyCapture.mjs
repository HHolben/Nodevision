// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMelodyCapture.mjs
// This module coordinates one MIDI editor instance's melody recording controls and preview. It owns recorder and preview cleanup while delegating host elements, tempo, and unsupported insertion reporting to the editor.
import { MelodyRecorder } from './MelodyRecorder.mjs';
import { framesToQuantizedNotes } from './MelodyQuantizer.mjs';
import { createMelodyPreviewPanel } from './MelodyPreviewPanel.mjs';

// Each editor owns its recorder and preview, including when several MIDI tabs exist.
export function createMidiMelodyCapture({ getCaptureHost, getPreviewHost, getTempo, getStatus, reportMidiEditError }) {
  let melodyRecorder = null;
  let melodyPreview = null;
  function openMelodyRecorder() {
    if (!getCaptureHost() || !getPreviewHost()) return;
    getCaptureHost().innerHTML = "";
    getCaptureHost().style.cssText = "border-top:1px solid #ddd;padding:12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#fbfbfb;";

    const status = document.createElement("span");
    status.style.cssText = "font:13px monospace;color:#555;";
    status.textContent = "Melody sketch: record one note at a time, then correct the preview before inserting.";

    const startBtn = document.createElement("button");
    startBtn.type = "button";
    startBtn.textContent = "Start Recording";

    const stopBtn = document.createElement("button");
    stopBtn.type = "button";
    stopBtn.textContent = "Stop and Preview";
    stopBtn.disabled = true;

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.textContent = "Close";

    getCaptureHost().append(startBtn, stopBtn, closeBtn, status);

    startBtn.addEventListener("click", async () => {
      try {
        getPreviewHost().innerHTML = "";
        melodyRecorder?.stop?.();
        melodyRecorder = new MelodyRecorder({
          onFrame: (frame) => {
            if (frame.frequency) {
              status.textContent = `Recording. Detected ${Math.round(frame.frequency)} Hz.`;
            }
          },
          onStatus: (message) => { status.textContent = message; },
        });
        await melodyRecorder.start();
        startBtn.disabled = true;
        stopBtn.disabled = false;
      } catch (err) {
        status.textContent = err?.message || String(err);
        status.style.color = "#b00020";
      }
    });

    stopBtn.addEventListener("click", () => {
      const frames = melodyRecorder?.stop?.() || [];
      startBtn.disabled = false;
      stopBtn.disabled = true;
      showMelodyPreview(frames);
    });

    closeBtn.addEventListener("click", () => {
      melodyRecorder?.stop?.();
      melodyRecorder = null;
      melodyPreview?.destroy?.();
      getCaptureHost().innerHTML = "";
      getPreviewHost().innerHTML = "";
    });
  }

  function showMelodyPreview(frames) {
    const notes = framesToQuantizedNotes(frames, { tempoBpm: getTempo(), gridBeats: 1 });
    melodyPreview = createMelodyPreviewPanel(getPreviewHost(), {
      onInsert: ({ notes: editedNotes, replace }) => insertRecordedMelody(editedNotes, { replace }),
      onClose: () => { getPreviewHost().innerHTML = ""; },
    });
    melodyPreview.render(notes);
    if (getStatus()) {
      getStatus().innerHTML = notes.length
        ? "<p style='color:#2e7d32;'>Detected melody notes are ready to review.</p>"
        : "<p style='color:#7a4b00;'>No clear monophonic notes were detected. Try a steadier hummed or whistled line.</p>";
    }
  }

  function insertRecordedMelody() {
    reportMidiEditError(new Error("Melody insertion is unavailable until it can preserve existing MIDI events."));
  }

  return {
    open: openMelodyRecorder,
    dispose() { melodyRecorder?.stop?.(); melodyRecorder = null; melodyPreview?.destroy?.(); melodyPreview = null; },
  };
}

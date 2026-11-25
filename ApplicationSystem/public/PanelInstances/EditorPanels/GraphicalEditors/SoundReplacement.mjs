// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/SoundReplacement.mjs
// This module prepares replacement audio for the sound editor and rejects incompatible WAV replacements before any file is saved.

import { decodeWav } from "/PanelInstances/Common/Waveform/Wav/DecodeWav.mjs";
import { toBase64FromBlob } from "./SoundRecordingHelpers.mjs";

export function setupSoundReplacement(panel, status, ext) {
  let base64 = "", mime = "", validWav = false, revision = 0;
  const input = document.createElement("input"); input.type = "file"; input.accept = "audio/*"; input.style.maxWidth = "420px"; panel.appendChild(input);
  const message = document.createElement("div"); message.style.cssText = "font:12px monospace;color:#666;"; message.textContent = "No replacement file loaded."; panel.appendChild(message);
  input.addEventListener("change", async () => {
    const current = ++revision, file = input.files?.[0]; base64 = ""; validWav = false;
    if (!file) return;
    try {
      if (ext === "wav") decodeWav(await file.arrayBuffer(), { filename: file.name });
      const data = await toBase64FromBlob(file);
      if (current !== revision) return;
      validWav = ext === "wav"; base64 = data; mime = file.type || "application/octet-stream";
      message.textContent = `Ready to replace with ${file.name} (${file.size.toLocaleString()} bytes)`;
      status.textContent = "Replacement loaded. Press Save to apply.";
    } catch (err) {
      if (current !== revision) return;
      validWav = false; message.textContent = `Replacement rejected: ${err.message}`; status.textContent = message.textContent;
    }
  });
  return { setRecorded(data, type) { revision++; base64 = data; mime = type; validWav = false; }, get(path) { if (!base64) throw new Error("No replacement audio loaded."); if (/\.wav(?:[?#]|$)/i.test(path) && !validWav) throw new Error("WAV replacement must be a validated WAV file."); return { base64, mime }; }, message };
}

// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/SoundReplacement.mjs
// This module prepares replacement audio for the sound editor and rejects incompatible WAV replacements before any file is saved.

import { decodeWav } from "/PanelInstances/Common/Waveform/Wav/DecodeWav.mjs";
import { toBase64FromBlob } from "./SoundRecordingHelpers.mjs";

export function setupSoundReplacement(panel, status, ext, onChange = () => {}) {
  let base64 = "", mime = "", validWav = false, loaded = false, revision = 0, pending = false, rejected = false;
  const input = document.createElement("input"); input.type = "file"; input.accept = "audio/*"; input.style.maxWidth = "420px"; panel.appendChild(input);
  const message = document.createElement("div"); message.style.cssText = "font:12px monospace;color:#666;"; message.textContent = "No replacement file loaded."; panel.appendChild(message);
  const clearButton = document.createElement('button'); clearButton.type = 'button'; clearButton.textContent = 'Clear replacement'; panel.appendChild(clearButton);
  function clear() { revision++; base64 = ''; validWav = loaded = false; pending = rejected = false; input.value = ''; message.textContent = 'No replacement file loaded.'; onChange(false); }
  clearButton.addEventListener('click', clear);
  input.addEventListener("change", async () => {
    const current = ++revision, file = input.files?.[0]; base64 = ""; validWav = loaded = false; rejected = false; onChange(false);
    pending = Boolean(file); if (!file) return;
    try {
      if (ext === "wav") decodeWav(await file.arrayBuffer(), { filename: file.name });
      const data = await toBase64FromBlob(file);
      if (current !== revision) return;
      validWav = ext === "wav"; loaded = true; base64 = data; mime = file.type || "application/octet-stream"; onChange(true);
      message.textContent = `Ready to replace with ${file.name} (${file.size.toLocaleString()} bytes)`;
      status.textContent = "Replacement loaded. Press Save to apply.";
    } catch (err) {
      if (current !== revision) return;
      validWav = false; rejected = true; message.textContent = `Replacement rejected: ${err.message}`; status.textContent = message.textContent;
    } finally { if (current === revision) pending = false; }
  });
  return { input, clearButton, hasSelection: () => Boolean(loaded || pending || rejected), clear, clearIfCurrent(value) { if (revision === value) clear(); }, setRecorded(data, type) { revision++; base64 = data; mime = type; loaded = true; validWav = false; rejected = false; onChange(true); }, get(path) { if (!loaded) throw new Error("No replacement audio loaded."); if (/\.wav(?:[?#]|$)/i.test(path) && !validWav) throw new Error("WAV replacement must be a validated WAV file."); return { base64, mime, revision }; }, message };
}

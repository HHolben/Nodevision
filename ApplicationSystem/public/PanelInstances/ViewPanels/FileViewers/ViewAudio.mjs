// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/ViewAudio.mjs
// This file renders audio files with native playback controls for quick listening.
import { renderAudioWaveformFromUrl } from "/PanelInstances/Common/AudioWaveform.mjs";
import { fileExt } from "./ViewAudio/wavTools.mjs";
import { mountWavViewer } from "./ViewAudio/WavViewer.mjs";

export async function renderFile(filename, viewPanel, iframe, serverBase) {
  viewPanel._dispose?.();
  viewPanel.innerHTML = "";
  const src = `${serverBase}/${filename}`;
  const ext = fileExt(filename);

  const audio = document.createElement("audio");
  audio.controls = true;
  audio.style.width = "100%";
  audio.src = src;

  const wrap = document.createElement("div");
  wrap.style.padding = "1rem";

  const title = document.createElement("p");
  title.style.marginTop = "0";
  title.innerHTML = `Audio file: <code>${filename}</code>`;

  const waveform = document.createElement("canvas");
  waveform.height = ext === "wav" ? 300 : 180;
  waveform.style.cssText = "width:100%;display:block;border:1px solid #333;background:#0a0a0a;margin-bottom:10px;";

  const waveStatus = document.createElement("div");
  waveStatus.style.cssText = "font:12px monospace;color:#666;margin-bottom:8px;";
  waveStatus.textContent = "Loading waveform...";

  const resizeWaveform = () => {
    const width = Math.max(300, Math.floor(wrap.clientWidth - 2));
    waveform.width = width;
  };
  resizeWaveform();

  wrap.appendChild(title);
  wrap.appendChild(waveStatus);
  wrap.appendChild(waveform);
  wrap.appendChild(audio);
  viewPanel.appendChild(wrap);

  let preview = null;
  viewPanel._dispose = () => { preview?.dispose(); audio.pause(); audio.removeAttribute("src"); audio.load(); };
  if (ext === "wav") {
    preview = mountWavViewer(wrap, waveform, waveStatus, src, filename);
    return;
  }

  try {
    await renderAudioWaveformFromUrl(src, waveform);
    waveStatus.textContent = "Waveform ready";
  } catch (err) {
    console.warn("ViewAudio waveform failed:", err);
    waveStatus.textContent = `Waveform unavailable: ${err?.message || err}`;
  }
}

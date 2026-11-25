// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/ViewAudio/WavViewer.mjs
// This module manages a static, channel-selectable WAV viewer preview and display-only controls while native audio playback remains independent.

import { createWavPreview } from "/PanelInstances/Common/Waveform/Wav/WavPreview.mjs";

export function mountWavViewer(wrap, canvas, status, src, filename) {
  const controls = document.createElement("div");
  controls.style.cssText = "margin:6px 0;display:flex;gap:8px;flex-wrap:wrap;align-items:center;font:12px monospace";
  controls.innerHTML = '<label>View Y zoom <input data-name="amplitudeScale" type="range" min="0.1" max="5" step="0.1" value="1"></label><label>View time <input data-name="timeScale" type="range" min="0.1" max="1" step="0.1" value="1"></label><label>View Y offset <input data-name="verticalOffset" type="range" min="-1" max="1" step="0.05" value="0"></label><label>View time position <input data-name="horizontalOffset" type="range" min="-1" max="1" step="0.01" value="-1"></label>';
  const selector = document.createElement("select"); selector.setAttribute("aria-label", "Waveform channel"); selector.hidden = true;
  controls.appendChild(selector); wrap.appendChild(controls);
  const preview = createWavPreview({ canvas, status, selector, host: wrap });
  const options = { amplitudeScale: 1, timeScale: 1, verticalOffset: 0, horizontalOffset: -1 };
  const redraw = () => preview.draw(options);
  controls.querySelectorAll("input").forEach(input => { input.oninput = () => { options[input.dataset.name] = Number(input.value); redraw(); }; });
  selector.onchange = () => preview.draw();
  preview.load(src, filename);
  return preview;
}

// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/SoundFamilyView.mjs
// Build the sound editor's audio and waveform controls.
import { escapeHTML } from './FamilyEditorCommon.mjs';

export function createSoundPanel(body, ext) {
  const panel = document.createElement('div');
  panel.style.cssText = 'display:flex;flex-direction:column;gap:10px;border:1px solid #c9c9c9;border-radius:8px;padding:12px;font:13px/1.45 monospace;background:#fafafa';
  body.appendChild(panel);
  const meta = document.createElement('div');
  meta.innerHTML = `<strong>Type:</strong> audio | <strong>Extension:</strong> ${escapeHTML(ext || '(none)')}`;
  panel.appendChild(meta);
  const audio = document.createElement('audio');
  audio.controls = true; audio.style.width = '100%'; panel.appendChild(audio);
  const waveformStatus = document.createElement('div');
  waveformStatus.style.cssText = 'font:12px monospace;color:#666;';
  waveformStatus.textContent = 'Loading waveform...'; panel.appendChild(waveformStatus);
  const waveform = document.createElement('canvas');
  waveform.height = 180;
  waveform.style.cssText = 'width:100%;display:block;border:1px solid #333;background:#0a0a0a;';
  panel.appendChild(waveform);
  const channelSelector = document.createElement('select');
  channelSelector.setAttribute('aria-label', 'Waveform channel');
  channelSelector.hidden = true; panel.appendChild(channelSelector);
  return { panel, audio, waveformStatus, waveform, channelSelector };
}

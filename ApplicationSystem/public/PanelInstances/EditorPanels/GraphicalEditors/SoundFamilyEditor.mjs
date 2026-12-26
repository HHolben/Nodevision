// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/SoundFamilyEditor.mjs
// This module renders audio editing, waveform preview, replacement, and microphone recording controls. It coordinates saving and releases resources owned by the active sound editor.
import {
  resetEditorHooks,
  ensureNodevisionState,
  createBaseLayout,
  fileExt,
  fetchArrayBuffer,
} from "./FamilyEditorCommon.mjs";
import { renderAudioWaveformFromUrl } from "/PanelInstances/Common/AudioWaveform.mjs";
import { chooseRecordingMimeType, toBase64FromBlob } from "./SoundRecordingHelpers.mjs";
import { createWavPreview } from "/PanelInstances/Common/Waveform/Wav/WavPreview.mjs";
import { createWaveformLayersProvider } from "/PanelInstances/Common/Waveform/Layers/WaveformLayersProvider.mjs";
import { registerWaveformProvider } from "/PanelInstances/Common/Waveform/Layers/WaveformLayerRegistry.mjs";
import { setupSoundReplacement } from "./SoundReplacement.mjs";
import { createWavEditorRecording } from "./WavEditorRecording.mjs";
import { createFamilyBinarySession } from './FamilyBinarySession.mjs';
import { createSoundPanel } from './SoundFamilyView.mjs';
import { createRecordingSourceSelection } from '/PanelInstances/Common/Waveform/Wav/RecordingSourceSelection.mjs';
import { createWavRecordingEnvironment } from './WavRecordingEnvironment.mjs';
import { createWavPlaybackControls } from './WavPlaybackControls.mjs';
import { createBrowserUsbRecordingDiscovery } from '/DeviceManagement/BrowserUsbRecordingDiscovery.mjs';

const NOTEBOOK_BASE = "/Notebook";

export async function renderEditor(filePath, container, { usbDiscovery, nativeRecording } = {}) {
  resetEditorHooks();
  ensureNodevisionState("SoundFamilyEditing");
  const { status, body } = createBaseLayout(container, `Sound Editor — ${filePath}`);

  const ext = fileExt(filePath);
  const ownedUsbDiscovery = ext === 'wav' && !usbDiscovery ? createBrowserUsbRecordingDiscovery() : null;
  const recordingEnvironment = ext === 'wav' ? createWavRecordingEnvironment({ usbDiscovery: usbDiscovery || ownedUsbDiscovery, nativeRecording }) : null;
  const recordingSelection = ext === 'wav' ? createRecordingSourceSelection({ catalog: recordingEnvironment.catalog }) : null;
  const bytes = ext === 'wav' ? null : await fetchArrayBuffer(filePath);
  const { panel, audio, waveformStatus, waveform, channelSelector } = createSoundPanel(body, ext);

  const resizeWaveform = () => {
    const width = Math.max(300, Math.floor(panel.clientWidth - 26));
    waveform.width = width;
  };
  resizeWaveform();

  let removeProvider, layersProvider;
  const onLayers = layers => {
    removeProvider?.(); layersProvider?.dispose(); removeProvider = layersProvider = null;
    if (layers) { layersProvider = createWaveformLayersProvider(layers, recordingSelection); removeProvider = registerWaveformProvider(panel, filePath, layersProvider); }
  };
  const wavPreview = ext === "wav" ? createWavPreview({ canvas: waveform, status: waveformStatus, selector: channelSelector, host: panel, onLayers }) : null;
  channelSelector.onchange = () => wavPreview?.draw();

  const updateWaveform = async (url) => {
    if (!url) return;
    resizeWaveform();
    waveformStatus.textContent = "Loading waveform...";
    if (wavPreview) return wavPreview.load(url, filePath);
    try {
      await renderAudioWaveformFromUrl(url, waveform);
      waveformStatus.textContent = "Waveform ready";
    } catch (err) {
      console.warn("Sound editor waveform failed:", err);
      waveformStatus.textContent = `Waveform unavailable: ${err?.message || err}`;
    }
  };

  const refreshAudioSrc = () => {
    const url = `${NOTEBOOK_BASE}/${filePath}?v=${Date.now()}`;
    audio.src = url;
    updateWaveform(url);
  };
  refreshAudioSrc();

  const controlsRow = document.createElement("div");
  controlsRow.style.cssText = "display:flex;gap:8px;align-items:center;flex-wrap:wrap;";
  panel.appendChild(controlsRow);

  const recordBtn = document.createElement("button");
  recordBtn.type = "button";
  recordBtn.textContent = "Record";
  controlsRow.appendChild(recordBtn);

  const recordHint = document.createElement("span");
  recordHint.style.cssText = "font:12px monospace;color:#666;";
  recordHint.textContent = ext === "wav" ? "WAV encoding is available. Recording requires an MDS acquisition adapter, device authorization, an operational session, and WAV editor integration." : "Records from your microphone and saves over the opened file.";
  controlsRow.appendChild(recordHint);

  // Keep replacement data and microphone recording resources scoped to this editor.
  let replacementBase64 = "";
  let replacementMime = "application/octet-stream";
  let binarySession;
  const replacement = setupSoundReplacement(panel, status, ext, selected => selected ? binarySession?.changed() : binarySession?.cleared());
  const replaceState = replacement.message;
  let playback;
  const wavRecording = ext === 'wav' ? createWavEditorRecording({ filePath, panel, recordButton: recordBtn, hint: recordHint, status, audio, updateWaveform, replacement, recordingSelection, recordingEnvironment, activateSave: () => { window.saveWYSIWYGFile = saveSoundFile; }, stopPlayback: () => playback?.stop() }) : null;
  if (wavRecording) {
    playback = createWavPlaybackControls({ panel, audio, preview: wavPreview, snapshot: () => wavRecording.playbackSnapshot(), valid: revision => wavRecording.playbackValid(revision), scopeSource: () => wavRecording.playbackScopeSource(), close: async () => { const toolbar = await import('/panels/createToolbar.mjs'); toolbar.hideToolbarSubToolbar('Play Signal'); } });
    wavRecording.openPlaybackToolbar = () => { try { playback.prepare(); window.dispatchEvent(new CustomEvent('nv-show-subtoolbar', { detail: { heading: 'Play Signal', force: true, toggle: false } })); } catch (error) { status.textContent = error.message; } };
    wavRecording.mountPlaybackToolbar = host => playback.mount(host);
  }
  if (!wavRecording) binarySession = await createFamilyBinarySession({ filePath, host:container, bytes, mode:'SoundFamilyEditing', content:path => replacement.get(path).base64, onSaved:refreshAudioSrc });

  let disposed = false;
  let recorder = null;
  let recorderStream = null;
  let recordingChunks = [];

  async function stopRecordingAndSave() {
    if (!recorder) return;
    const currentRecorder = recorder;
    await new Promise((resolve) => {
      currentRecorder.addEventListener("stop", resolve, { once: true });
      currentRecorder.stop();
    });
  }

  if (ext !== 'wav') recordBtn.addEventListener("click", async () => {
    if (recorder && recorder.state === "recording") {
      recordBtn.disabled = true;
      status.textContent = "Stopping recording...";
      try {
        await stopRecordingAndSave();
      } finally {
        recordBtn.disabled = false;
      }
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = "Recording unavailable: browser does not support microphone capture.";
      return;
    }

    try {
      recorderStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (disposed) { recorderStream.getTracks().forEach(track => track.stop()); recorderStream = null; return; }
      recordingChunks = [];
      const mimeType = chooseRecordingMimeType(ext);
      recorder = mimeType
        ? new MediaRecorder(recorderStream, { mimeType })
        : new MediaRecorder(recorderStream);

      recorder.addEventListener("dataavailable", (event) => {
        if (event.data && event.data.size > 0) recordingChunks.push(event.data);
      });

      recorder.addEventListener("stop", async () => {
        let staged = false;
        try {
          if (disposed) return;
          const blob = new Blob(recordingChunks, { type: recorder.mimeType || "audio/webm" });
          const base64 = await toBase64FromBlob(blob);
          if (disposed) return;
          replacementBase64 = base64;
          replacementMime = blob.type || "audio/webm";
          replacement.setRecorded(replacementBase64, replacementMime);
          staged = true;
          replaceState.textContent = `Recorded ${Math.round(blob.size / 1024)} KB; ready to save.`;
          const saved = await binarySession.save(filePath);
          replaceState.textContent = saved ? `Recorded ${Math.round(blob.size / 1024)} KB and saved over ${filePath}.` : `Recorded ${Math.round(blob.size / 1024)} KB; replacement remains unsaved.`;
          status.textContent = saved ? "Recording saved successfully." : "Recording remains unsaved. Activate this editor and use Save.";
        } catch (err) {
          console.warn("Sound record save failed:", err);
          status.textContent = `${staged ? 'Recording captured but not saved' : 'Recording failed'}: ${err?.message || err}`;
        } finally {
          if (recorderStream) {
            recorderStream.getTracks().forEach((track) => track.stop());
          }
          recorderStream = null;
          recorder = null;
          recordingChunks = [];
          recordBtn.textContent = "Record";
        }
      });

      recorder.start();
      recordBtn.textContent = "Stop";
      status.textContent = "Recording... click Stop to save over this file.";
    } catch (err) {
      console.warn("Microphone access failed:", err);
      status.textContent = `Microphone access failed: ${err?.message || err}`;
      if (recorderStream) recorderStream.getTracks().forEach((track) => track.stop());
      recorderStream = null;
      recorder = null;
      recordingChunks = [];
      recordBtn.textContent = "Record";
    }
  });

  const saveSoundFile = async (path = filePath) => {
    if (wavRecording?.isDirty() || (wavRecording?.canSave() && !replacement.hasSelection())) return wavRecording.save(path);
    const selected = replacement.get(path);
    if (wavRecording) return wavRecording.saveReplacement(path, selected);
    return binarySession.save(path);
  };

  if (wavRecording) window.saveWYSIWYGFile = saveSoundFile;
  status.textContent = "Sound editor ready";
  return () => {
    disposed = true;
    if (recorder?.state === "recording") recorder.stop();
    recorderStream?.getTracks().forEach(track => track.stop());
    binarySession?.destroy();
    playback?.dispose();
    wavRecording?.dispose();
    wavPreview?.dispose();
    recordingSelection?.dispose();
    recordingEnvironment?.dispose();
    ownedUsbDiscovery?.dispose();
    audio.pause(); audio.removeAttribute("src"); audio.load();
    if (window.saveWYSIWYGFile === saveSoundFile) window.saveWYSIWYGFile = undefined;
  };
}

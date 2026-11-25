// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorDom.mjs
// This module creates the MIDI editor host and its score, status, and melody controls. It preserves the scroll listener supplied by the owning editor without retaining document or audio state.

// Construct the host before publishing its workspace context.
export function createMidiEditorRoot(container) {
  const wrapper = document.createElement("div");
  wrapper.id = "midi-editor-root";
  wrapper.style.display = "flex";
  wrapper.style.flexDirection = "column";
  wrapper.style.height = "100%";
  wrapper.style.width = "100%";
  container.appendChild(wrapper);
  wrapper.tabIndex = 0;
  wrapper.setAttribute("aria-label", "MIDI score editor");

  return wrapper;
}

// Attach the score and capture surfaces after the host context is installed.
export function createMidiEditorElements(wrapper, scheduleVisibleSystems) {
  const editorArea = document.createElement("div");
  editorArea.id = "midi-editing-area";
  editorArea.style.flex = "1";
  editorArea.style.overflow = "auto";
  editorArea.style.padding = "12px";
  editorArea.addEventListener("scroll", scheduleVisibleSystems, { passive: true });
  wrapper.appendChild(editorArea);

  const rendererDiv = document.createElement("div");
  rendererDiv.id = "vf-renderer";
  editorArea.appendChild(rendererDiv);

  const statusDiv = document.createElement("div");
  statusDiv.id = "midi-status";
  statusDiv.style.marginTop = "1em";
  statusDiv.textContent = "Loading MIDI file…";
  editorArea.appendChild(statusDiv);

  const melodyCaptureHost = document.createElement("div");
  melodyCaptureHost.id = "midi-melody-capture";
  editorArea.appendChild(melodyCaptureHost);

  const melodyPreviewHost = document.createElement("div");
  melodyPreviewHost.id = "midi-melody-preview";
  editorArea.appendChild(melodyPreviewHost);

  return { editorArea, rendererDiv, statusDiv, melodyCaptureHost, melodyPreviewHost };
}

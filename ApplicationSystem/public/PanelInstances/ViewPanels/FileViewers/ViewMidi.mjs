// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/ViewMidi.mjs
// This module loads MIDI files and coordinates the viewer's independent rendering and playback components.

import { beginMidiLoad } from "/utils/midiLoadDiagnostics.mjs";
import { fetchMidiFile } from "/utils/midiFileLoading.mjs";

import { normalizeNotebookRelativePath, toNotebookAssetUrl } from '/utils/notebookPath.mjs';
import { extractNoteRangesFromMIDI } from '/utils/midiPreview.mjs';
import { parseMIDI, renderInfoTable } from './MidiViewerParts/MidiViewerParsing.mjs';
import { installPlaybackTools } from './MidiViewerParts/MidiViewerPlayback.mjs';
import { renderPianoRoll } from "./MidiViewerParts/MidiPianoRoll.mjs";
import { renderSheet } from "./MidiViewerParts/MidiStaffPreview.mjs";
import { viewerNotation } from './MidiViewerParts/MidiViewerClefs.mjs';


export async function renderFile(filePath, panel, iframe, serverBase, options = {}) {
  panel.innerHTML = '';

  const normalizedPath = normalizeNotebookRelativePath(filePath);

  if (
    !normalizedPath ||
    (!normalizedPath.toLowerCase().endsWith('.mid') &&
     !normalizedPath.toLowerCase().endsWith('.midi'))
  ) {
    panel.innerHTML = `<p>No MIDI file selected.</p>`;
    return;
  }

  const operation = beginMidiLoad("viewer");
  const controller = new AbortController();
  const token = {};
  let resizeObserver = null, resizeFrame = null;
  panel.__nvMidiViewToken = token;
  panel._dispose = () => { controller.abort(); resizeObserver?.disconnect(); if (resizeFrame !== null) cancelAnimationFrame(resizeFrame); panel.__nvMidiViewContext?.destroy(); delete panel.__nvMidiViewContext; if (panel.__nvMidiViewToken === token) delete panel.__nvMidiViewToken; };
  const isCurrent = () => panel.isConnected && panel.__nvMidiViewToken === token && (!options.isCurrent || options.isCurrent());
  panel.textContent = 'Loading MIDI file…';

  try {
    const buffer = await fetchMidiFile(toNotebookAssetUrl(normalizedPath), { signal: controller.signal, operation, force: options.freshMidiRequest === true });
    if (!isCurrent()) return false;
    panel.replaceChildren();
    operation?.record("parse-start");
    let header = { format: 0, tracks: 0, division: 480 };
    let tracks = [];
    let noteRanges = { division: 480, notes: [] };

    const parsed = parseMIDI(buffer);
    header = parsed.header;
    tracks = parsed.tracks;
    renderInfoTable(header, tracks, panel);

    try {
      noteRanges = extractNoteRangesFromMIDI(buffer, { maxNotes: Infinity });
    } catch (err) {
      console.warn("ViewMIDI note range parse fallback:", err);
      throw new Error(`Cannot read MIDI note data: ${err.message}`, { cause: err });
    }

    operation?.record("parsed");
    const playheads = {};
    const viewState = renderPianoRoll(noteRanges, panel, playheads);
    operation?.record("piano-roll");
    const playback = installPlaybackTools(viewState, noteRanges, playheads);
    panel.__nvMidiViewContext = playback;
    if (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(panel)) {
      playback.activate();
      window.__nvActivateFileViewHost?.(panel);
    }
    const pageState = { offset: 0 };
    let notation = {clefs:[],rests:[]};
    try { notation = viewerNotation(buffer); } catch (error) { console.warn('MIDI viewer notation metadata unavailable:', error); }
    const renderStaff = () => renderSheet({ buffer, division: header.division, noteRanges, viewState, document:notation.doc, trackClefs:notation.clefs, trackRests:notation.rests }, panel, playheads, pageState, renderStaff);
    renderStaff();
    operation?.record("staff-mounted");
    viewState?.onSelectionChanged?.(() => { pageState.tracks?.clear(); pageState.scorePage=0; pageState.anchorTick=null; renderStaff(); });
    if (typeof ResizeObserver === 'function') {
      let lastWidth = panel.clientWidth;
      resizeObserver = new ResizeObserver(() => {
        if (!isCurrent() || panel.clientWidth === lastWidth) return;
        lastWidth = panel.clientWidth;
        if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(() => { resizeFrame = null; if (isCurrent()) renderStaff(); });
      });
      resizeObserver.observe(panel);
    }

  } catch (err) {
    if (!isCurrent() || err?.name === 'AbortError') return false;
    operation?.record('error', { message: err?.message || String(err) });
    console.error('Error loading MIDI:', err);
    const message = document.createElement('p');
    message.style.color = 'red';
    message.textContent = `Error loading MIDI file: ${err.message}`;
    panel.replaceChildren(message);
    return false;
  }
}

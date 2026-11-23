import { beginMidiLoad } from "/utils/midiLoadDiagnostics.mjs";
import { fetchMidiFile } from "/utils/midiFileLoading.mjs";
import { notifyFileSaved } from "/ToolbarCallbacks/file/saveFile/utils.mjs";
import { measureMidiActivation } from "/panels/midiActivationProfile.mjs";
import { structuralReplaySplices } from "./MIDIeditorComponents/MidiStructuralReplay.mjs";
// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditor.mjs
// This file defines browser-side MIDIeditor logic for the Nodevision UI. It renders interface components and handles user interactions.
// note deletion, and vertical drag pitch editing.

import { parseMidiDocument, serializeMidiDocument } from "./MIDIeditorComponents/MidiDocument.mjs";
import { createScoreLayout, updateScoreLayoutDurations, updateScoreLayoutStructure, visibleSystemRange, systemForNote, STAFF_GAP, STAFF_TOP } from "./MIDIeditorComponents/MidiScoreLayout.mjs";
import { createMidiHistory } from "./MIDIeditorComponents/MidiHistory.mjs";
import { updateToolbarState } from "/panels/createToolbar.mjs";
import { ensureMidEditorModeLayout } from "/panels/workspace.mjs";
import { VexFlow as VF } from "/lib/vexflow/build/esm/entry/vexflow.js";
import { normalizeNotebookRelativePath, toNotebookAssetUrl } from "/utils/notebookPath.mjs";
import { MelodyRecorder } from "./MIDIeditorComponents/MelodyRecorder.mjs";
import { framesToQuantizedNotes } from "./MIDIeditorComponents/MelodyQuantizer.mjs";
import { createMelodyPreviewPanel } from "./MIDIeditorComponents/MelodyPreviewPanel.mjs";

// The workspace may keep several MIDI tabs alive at once. Each instance owns
// its document, history, rendering, and callbacks; only the foreground instance
// publishes the legacy global toolbar/save APIs.
let activeMidiInstance = null;
const midiHostInstances = new WeakMap();
function createMidiEditorInstance() {
const instanceToken = {};
let currentMidiBuffer = null;
let midiDocument = null;
let midiHistory = null;
let currentFilePath = null;
let scoreTrack = null;
let currentNotesData = []; // [{ midi: number|null, duration: 'q', rest: boolean }]
let selectedNoteIndex = -1;
let selectedNoteIds = new Set();
let selectedNoteId = null;
let selectionAnchorId = null;
let midiIsDirty = false;

let playbackTempoBpm = 120;
let playbackState = {
  status: "stopped", // 'stopped' | 'playing' | 'paused'
  index: 0,
  remainingMs: 0,
  noteStartedAt: 0,
  noteDurationMs: 0,
  currentEntry: null,
  activeIndex: -1,
  timeoutId: null,
  ctx: null,
  osc: null,
  gain: null,
};

let notePreviewState = {
  osc: null,
  gain: null,
};

let midiRoot = null;
let rendererDiv = null;
let editorAreaDiv = null;
let statusDiv = null;
let durationSelectEl = null;
let melodyCaptureHost = null;
let melodyPreviewHost = null;
let melodyRecorder = null;
let melodyPreview = null;

let renderedNotes = [];
let renderedNoteXs = [];
let renderedNoteBoxes = [];
let activeStave = null;
let scoreLayout = null;
let mountedSystems = new Map();
let systemScrollFrame = null;
let noteScrollFrame = null;
let scoreWidth = 0;
let scoreStaveWidth = 0;
let scoreFormatWidth = 0;
let lastViewportHeight = null;
let dragState = null;
let marqueeState = null;
let selectedElementType = null; // "note" | "rest" | "cleff" | null
let currentClef = "treble";
let pendingDragMidi = null;
let dragRenderFrame = null;

let keydownHandler = null;
let resizeHandler = null;
let activeMidiCleanup = null;
let midiRenderGeneration = 0;

const NOTE_NAMES = ["c", "c#", "d", "d#", "e", "f", "f#", "g", "g#", "a", "a#", "b"];
const DURATION_VALUES = new Set(["w", "h", "q", "8"]);

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function syncMidiDirty() {
  midiIsDirty = Boolean(midiHistory?.dirty);
  if (activeMidiInstance === instanceToken && window.NodevisionState?.fileIsDirty !== midiIsDirty) updateToolbarState({ fileIsDirty: midiIsDirty }, { rebuildDropdowns: false });
}

function midiToVexKey(midi) {
  const n = Math.max(0, Math.min(127, Math.round(midi)));
  const name = NOTE_NAMES[n % 12];
  const oct = Math.floor(n / 12) - 1;
  return `${name}/${oct}`;
}

function midiFromY(baseMidi, deltaY) {
  // ~6px per semitone keeps dragging stable while still responsive.
  const deltaSemitones = Math.round((-deltaY) / 6);
  return Math.max(24, Math.min(96, baseMidi + deltaSemitones));
}

function scoreProfileStart() { return Array.isArray(window.__midiScoreProfile) ? performance.now() : null; }
function scoreProfileEnd(stage, start, detail) { if (start !== null) window.__midiScoreProfile?.push({ stage, ms: performance.now() - start, ...detail }); }
function notationDuration(note) {
  const division = midiDocument.division & 0x8000 ? null : midiDocument.division;
  const values = [["w", 4], ["h", 2], ["q", 1], ["8", 0.5]];
  const beats = division ? (note.off.tick - note.on.tick) / division : 1;
  return values.reduce((best, candidate) => Math.abs(candidate[1] - beats) < Math.abs(best[1] - beats) ? candidate : best)[0];
}
function rebuildScoreView() {
  const profileStart = scoreProfileStart();
  const track = midiDocument.tracks.find(t => midiDocument.noteOrder.count(t) > 0) || midiDocument.tracks[0];
  scoreTrack = track || null;
  currentNotesData = midiDocument.noteOrder.range(track, 0, midiDocument.noteOrder.count(track)).map(note => ({
    midi: note.on.data[1], duration: notationDuration(note), rest: false, note,
  }));
  scoreLayout = null;
  updateSelectionType();
  scoreProfileEnd("scoreView", profileStart);
}
function extractNotesForEditor(buffer) {
  const parseStart = scoreProfileStart();
  midiDocument = measureMidiActivation("midi:parseAndIndexes", () => parseMidiDocument(buffer));
  scoreProfileEnd("parseAndIndexes", parseStart);
  midiHistory = createMidiHistory(midiDocument);
  rebuildScoreView();
  return currentNotesData;
}

function durationTicks(duration) {
  if (!midiDocument || midiDocument.division & 0x8000) throw new Error("Duration editing is unavailable for SMPTE time division.");
  const ticks = midiDocument.division * ({ w: 4, h: 2, q: 1, "8": 0.5 }[duration] || 1);
  if (!Number.isInteger(ticks)) throw new Error("This duration cannot be represented exactly in this file's tick division.");
  return ticks;
}
function reportMidiEditError(error) {
  if (statusDiv) statusDiv.textContent = error.message || String(error);
}

function clearRenderEventHandlers() {
  if (!rendererDiv) return;
  rendererDiv.onpointerdown = null;
  rendererDiv.onpointermove = null;
  rendererDiv.onpointerup = null;
  rendererDiv.onpointerleave = null;
  rendererDiv.onpointercancel = null;
}

function closestRenderedIndexFromPoint(x, y) {
  if (!renderedNoteBoxes.length) return -1;
  let bestIdx = -1;
  let bestDist = Infinity;
  for (const i of mountedNoteIndices()) {
    const box = renderedNoteBoxes[i];
    if (!box) continue;
    const centerX = box.x + box.w / 2;
    const centerY = box.y + box.h / 2;
    const dy = Math.abs(centerY - y);
    if (dy > 48) continue;
    const d = Math.abs(centerX - x) + dy * 0.5;
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestDist <= 32 ? bestIdx : -1;
}

function scheduleDragRender() {
  if (dragRenderFrame !== null) return;
  dragRenderFrame = window.requestAnimationFrame(() => {
    dragRenderFrame = null;
    if (dragState) {
      for (const index of dragState.indices) {
        const note = currentNotesData[index], start = dragState.startMidis.get(index);
        const group = renderedNotes[index]?.getSVGElement?.();
        if (group && note && Number.isFinite(start)) group.style.transform = `translateY(${(start - note.midi) * 6}px)`;
      }
    }
    if (pendingDragMidi !== null && statusDiv) {
      statusDiv.innerHTML = `<p style=\"color:#333;\">Selected note moved to ${midiToVexKey(pendingDragMidi)}.</p>`;
      pendingDragMidi = null;
    }
  });
}

function isIndexSelected(index) {
  return selectedNoteIds.has(currentNotesData[index]?.note.id);
}

function isIndexPlaying(index) {
  return playbackState.status === "playing" && playbackState.activeIndex === index;
}

function applyNoteStyle(vexNote, style) {
  if (!style || !vexNote) return;
  vexNote.setStyle(style);
}

function setPlaybackActiveIndex(index, { rerender = true } = {}) {
  const next = Number.isInteger(index) && index >= 0 ? index : -1;
  if (playbackState.activeIndex === next) return;
  const previous = playbackState.activeIndex;
  playbackState.activeIndex = next;
  if (rerender && rendererDiv?.isConnected) {
    updatePlaybackHighlight(previous);
    updatePlaybackHighlight(next);
  }
}

// VexFlow retains a group for each note. Highlight that group without formatting
// and rebuilding every staff on each playback timer callback.
function updatePlaybackHighlight(index) {
  const group = renderedNotes[index]?.getSVGElement?.();
  if (!group) return;
  const filter = isIndexPlaying(index)
    ? "brightness(0) saturate(100%) invert(34%) sepia(92%) saturate(1720%) hue-rotate(190deg) brightness(92%)"
    : (isIndexSelected(index) ? "brightness(0) saturate(100%) invert(55%) sepia(100%) saturate(2086%) hue-rotate(359deg) brightness(102%)" : "");
  if (group.style.filter !== filter) group.style.filter = filter;
}
function refreshNoteHighlights() {
  for (const index of mountedNoteIndices()) updatePlaybackHighlight(index);
}

function getSelectedIndices() {
  if (!midiDocument || !scoreTrack) return [];
  const indices = [];
  for (const id of selectedNoteIds) {
    const note = midiDocument.noteOrder.byId(id);
    if (note?.track !== scoreTrack) continue;
    const rank = midiDocument.noteOrder.rank(note);
    if (rank >= 0) indices.push(rank);
  }
  return indices.sort((a, b) => a - b);
}
function selectionSnapshot() {
  return { ids: [...selectedNoteIds], primary: selectedNoteId, anchor: selectionAnchorId };
}
function restoreSelection(snapshot) {
  selectedNoteIds = new Set(snapshot?.ids || []);
  selectedNoteId = snapshot?.primary ?? null;
  selectionAnchorId = snapshot?.anchor ?? null;
  updateSelectionType();
}
function updateSelectionType() {
  const note = midiDocument?.noteOrder.byId(selectedNoteId);
  selectedNoteIndex = note?.track === scoreTrack && selectedNoteIds.has(selectedNoteId) ? midiDocument.noteOrder.rank(note) : -1;
  if (selectedNoteIndex < 0) {
    selectedNoteIndex = getSelectedIndices().at(-1) ?? -1;
    if (selectedNoteIndex >= 0) selectedNoteId = currentNotesData[selectedNoteIndex]?.note.id ?? null;
  }
  const selected = currentNotesData[selectedNoteIndex];
  selectedElementType = selected ? (selected.rest ? "rest" : "note") : null;
}

function clearNoteSelection() {
  selectedNoteIds.clear(); selectedNoteId = null; selectionAnchorId = null;
  selectedNoteIndex = -1; selectedElementType = null;
}
function selectSingleIndex(index) {
  const id = currentNotesData[index]?.note.id;
  if (id === undefined) { clearNoteSelection(); return; }
  selectedNoteIds = new Set([id]); selectedNoteId = id; selectionAnchorId = id;
  updateSelectionType();
}
function addIndexToSelection(index) {
  const id = currentNotesData[index]?.note.id;
  if (id === undefined) return;
  selectedNoteIds.add(id); selectedNoteId = id;
  if (selectionAnchorId === null) selectionAnchorId = id;
  updateSelectionType();
}
function selectRangeToIndex(index) {
  const anchorNote = midiDocument?.noteOrder.byId(selectionAnchorId);
  const anchor = anchorNote?.track === scoreTrack ? midiDocument.noteOrder.rank(anchorNote) : -1;
  if (anchor < 0) { selectSingleIndex(index); return; }
  const start = Math.min(anchor, index), end = Math.max(anchor, index);
  selectedNoteIds = new Set(currentNotesData.slice(start, end + 1).map(entry => entry.note.id));
  selectedNoteId = currentNotesData[index]?.note.id ?? null;
  updateSelectionType();
}
function setSelectionFromIndices(indices) {
  const ids = indices.map(index => currentNotesData[index]?.note.id).filter(id => id !== undefined);
  selectedNoteIds = new Set(ids); selectedNoteId = ids.at(-1) ?? null;
  if (selectedNoteId !== null) selectionAnchorId = selectedNoteId;
  updateSelectionType();
}

function rectangleIntersects(a, b) {
  return a.x <= b.x + b.w && a.x + a.w >= b.x && a.y <= b.y + b.h && a.y + a.h >= b.y;
}

function* mountedNoteIndices() {
  for (const mounted of mountedSystems.values()) yield* mounted.indices;
}
function indicesInsideRect(rect) {
  const selected = [];
  for (const i of mountedNoteIndices()) {
    const box = renderedNoteBoxes[i];
    if (box && rectangleIntersects(rect, box)) selected.push(i);
  }
  return selected;
}

function makeMarqueeElement() {
  const el = document.createElement("div");
  el.style.cssText = "position:absolute;border:1px solid #2b6cb0;background:rgba(43,108,176,0.14);pointer-events:none;z-index:5;";
  return el;
}

function updateMarqueeElement(state, localX, localY) {
  const x = Math.min(state.startX, localX);
  const y = Math.min(state.startY, localY);
  const w = Math.abs(localX - state.startX);
  const h = Math.abs(localY - state.startY);
  Object.assign(state.el.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` });
  return { x, y, w, h };
}

function vexBoundingBoxToObject(bb) {
  if (!bb) return null;
  const x = typeof bb.getX === "function" ? bb.getX() : bb.x;
  const y = typeof bb.getY === "function" ? bb.getY() : bb.y;
  const w = typeof bb.getW === "function" ? bb.getW() : bb.w;
  const h = typeof bb.getH === "function" ? bb.getH() : bb.h;
  if (![x, y, w, h].every((v) => Number.isFinite(Number(v)))) return null;
  return { x: Number(x), y: Number(y), w: Number(w), h: Number(h) };
}

function renderVisibleSystems(viewport = null) {
  if (!scoreLayout || !rendererDiv || !editorAreaDiv) return;
  const renderStart = scoreProfileStart();
  const geometryStart = scoreProfileStart();
  const viewportTop = Math.max(0, viewport ? viewport.scrollTop - viewport.rendererTop : editorAreaDiv.scrollTop - rendererDiv.offsetTop);
  const viewportHeight = viewport ? viewport.height : editorAreaDiv.clientHeight;
  lastViewportHeight = viewportHeight;
  scoreProfileEnd("viewportRead", geometryStart);
  const { first, end } = visibleSystemRange(scoreLayout, viewportTop, viewportHeight);
  for (const [rowIndex, mounted] of mountedSystems) {
    if (rowIndex >= first && rowIndex <= end) continue;
    mounted.host.remove();
    for (const index of mounted.indices) { delete renderedNotes[index]; delete renderedNoteXs[index]; delete renderedNoteBoxes[index]; }
    mountedSystems.delete(rowIndex);
  }
  const newlyMounted = [];
  for (let rowIndex = first; rowIndex <= end; rowIndex += 1) {
    if (mountedSystems.has(rowIndex)) continue;
    const constructionStart = scoreProfileStart();
    const row = scoreLayout.systems[rowIndex];
    const host = document.createElement("div");
    host.style.cssText = `position:absolute;left:0;top:${rowIndex * STAFF_GAP}px;`;
    const mountStart = scoreProfileStart();
    rendererDiv.appendChild(host);
    scoreProfileEnd("domMount", mountStart, { systems: 1 });
    const renderer = new VF.Renderer(host, VF.Renderer.Backends.SVG);
    renderer.resize(scoreWidth, STAFF_GAP + STAFF_TOP);
    const ctx = renderer.getContext(); ctx.setFont("Arial", 10);
    const stave = new VF.Stave(10, STAFF_TOP, scoreStaveWidth);
    stave.addClef(currentClef || "treble").setContext(ctx).draw();
    if (!activeStave) activeStave = stave;
    const indices = [];
    for (let i = row.start; i < row.end; i += 1) indices.push(i);
    const notes = indices.map(index => {
      const note = makeVexNote(currentNotesData[index], index); renderedNotes[index] = note; return note;
    });
    if (notes.length) {
      const voice = new VF.Voice({ num_beats: 4, beat_value: 4 }).setStrict(false).addTickables(notes);
      const formatStart = scoreProfileStart();
      new VF.Formatter().joinVoices([voice]).format([voice], scoreFormatWidth);
      scoreProfileEnd("format", formatStart);
      const drawStart = scoreProfileStart();
      voice.draw(ctx, stave);
      scoreProfileEnd("svgDraw", drawStart);
      const hitBoxStart = scoreProfileStart();
      for (let j = 0; j < notes.length; j += 1) {
        const index = indices[j], box = vexBoundingBoxToObject(notes[j].getBoundingBox?.());
        renderedNoteXs[index] = Number(notes[j].getAbsoluteX?.() || 0);
        renderedNoteBoxes[index] = box && { ...box, y: box.y + rowIndex * STAFF_GAP };
      }
      scoreProfileEnd("hitBoxes", hitBoxStart, { notes: notes.length });
    }
    if (constructionStart !== null) scoreProfileEnd("systemConstructionInclusive", constructionStart, { notes: notes.length, svgElements: host.querySelectorAll("svg *").length });
    mountedSystems.set(rowIndex, { host, indices });
    newlyMounted.push(...indices);
  }
  const highlightStart = scoreProfileStart();
  for (const index of newlyMounted) updatePlaybackHighlight(index);
  updatePlaybackHighlight(playbackState.activeIndex);
  scoreProfileEnd("highlight", highlightStart, { notes: newlyMounted.length });
  scoreProfileEnd("mountVisible", renderStart);
}
function invalidateNoteSystems(indices) {
  const rows = new Set(indices.map(index => systemForNote(scoreLayout, index)));
  for (const row of rows) {
    const mounted = mountedSystems.get(row);
    if (!mounted) continue;
    mounted.host.remove();
    for (const index of mounted.indices) { delete renderedNotes[index]; delete renderedNoteXs[index]; delete renderedNoteBoxes[index]; }
    mountedSystems.delete(row);
  }
  renderVisibleSystems();
}
function noteIsVisible(index) {
  const box = renderedNoteBoxes[index];
  if (!box || !editorAreaDiv || !rendererDiv) return false;
  const top = rendererDiv.offsetTop + box.y;
  return top + box.h >= editorAreaDiv.scrollTop && top <= editorAreaDiv.scrollTop + editorAreaDiv.clientHeight;
}
function viewportAnchor() {
  if (!scoreLayout || !editorAreaDiv || !rendererDiv || !currentNotesData.length) return null;
  const scrollTop = editorAreaDiv.scrollTop, rendererTop = rendererDiv.offsetTop, height = editorAreaDiv.clientHeight;
  const top = Math.max(0, scrollTop - rendererTop);
  const row = visibleSystemRange(scoreLayout, top, 0, 0).first;
  const index = scoreLayout.systems[row]?.start ?? 0;
  return { id: currentNotesData[index]?.note.id, index, row, offset: scrollTop - rendererTop - row * STAFF_GAP, scrollTop, rendererTop, height };
}
function restoreViewportAnchor(anchor) {
  if (!anchor || !scoreLayout || !currentNotesData.length) return null;
  const start = scoreProfileStart();
  const note = midiDocument.noteOrder.byId(anchor.id);
  let index = note?.track === scoreTrack ? midiDocument.noteOrder.rank(note) : -1;
  if (index < 0 && note?.track === scoreTrack) index = midiDocument.noteOrder.insertionRank(note);
  if (index < 0) index = anchor.index;
  index = Math.min(index, currentNotesData.length - 1);
  const row = systemForNote(scoreLayout, index);
  const scrollTop = row >= 0 ? anchor.rendererTop + row * STAFF_GAP + anchor.offset : anchor.scrollTop;
  if (scrollTop !== anchor.scrollTop) editorAreaDiv.scrollTop = scrollTop;
  scoreProfileEnd("scrollAnchor", start);
  return { scrollTop, rendererTop: anchor.rendererTop, height: anchor.height };
}
function incrementalBatchIsPractical(runs) {
  // Each separate run can reflow a long suffix. Prefer one linear rebuild
  // when that conservative work estimate exceeds a full score traversal.
  return runs.length <= 1 || runs.length * scoreLayout.systems.length <= currentNotesData.length;
}
function updateStructureView(at, removed, inserted, anchor, { deferRender = false } = {}) {
  const profileStart = scoreProfileStart();
  const entriesStart = scoreProfileStart();
  currentNotesData.splice(at, removed);
  for (let i = 0; i < inserted.length; i += 1024) {
    const entries = inserted.slice(i, i + 1024).map(note => ({ midi: note.on.data[1], duration: notationDuration(note), rest: false, note }));
    currentNotesData.splice(at + i, 0, ...entries);
  }
  scoreProfileEnd("notationEntries", entriesStart);
  const change = updateScoreLayoutStructure(scoreLayout, currentNotesData, scoreFormatWidth, at, removed, inserted.length);
  const oldNotes = renderedNotes, oldXs = renderedNoteXs, oldBoxes = renderedNoteBoxes;
  renderedNotes = []; renderedNoteXs = []; renderedNoteBoxes = [];
  const nextMounted = new Map();
  let systemsRemounted = 0;
  for (const [oldRow, mounted] of mountedSystems) {
    if (oldRow >= change.first && oldRow < change.oldResume) { mounted.host.remove(); systemsRemounted += 1; continue; }
    const shifted = oldRow >= change.oldResume;
    const row = shifted ? change.newResume + oldRow - change.oldResume : oldRow;
    const indices = mounted.indices.map(index => index + (shifted ? change.delta : 0));
    if (row !== oldRow) mounted.host.style.top = `${row * STAFF_GAP}px`;
    for (let i = 0; i < indices.length; i += 1) {
      const from = mounted.indices[i], to = indices[i], box = oldBoxes[from];
      renderedNotes[to] = oldNotes[from]; renderedNoteXs[to] = oldXs[from];
      renderedNoteBoxes[to] = box && { ...box, y: box.y + (row - oldRow) * STAFF_GAP };
    }
    nextMounted.set(row, { host: mounted.host, indices });
  }
  mountedSystems = nextMounted;
  rendererDiv.style.height = `${scoreLayout.height}px`;
  const viewport = restoreViewportAnchor(anchor);
  if (!deferRender) updateSelectionType();
  scoreProfileEnd("structuralReflow", profileStart, { systemsReflowed: change.systemsReflowed, systemsRemounted });
  if (!deferRender) renderVisibleSystems(viewport);
}
function updateDurationSystems(indices) {
  if (!scoreLayout || !indices.length) return;
  const profileStart = scoreProfileStart();
  const scrollTop = editorAreaDiv.scrollTop, rendererTop = rendererDiv.offsetTop, height = editorAreaDiv.clientHeight;
  const top = Math.max(0, scrollTop - rendererTop);
  const oldRow = visibleSystemRange(scoreLayout, top, 0, 0).first;
  const anchor = scoreLayout.systems[oldRow]?.start ?? 0;
  const { first, last, systemsReflowed } = updateScoreLayoutDurations(scoreLayout, currentNotesData, scoreFormatWidth, indices);
  let systemsRemounted = 0;
  for (const [row, mounted] of mountedSystems) {
    if ((row < first || row > last) && row < scoreLayout.systems.length) continue;
    mounted.host.remove(); systemsRemounted += 1;
    for (const index of mounted.indices) { delete renderedNotes[index]; delete renderedNoteXs[index]; delete renderedNoteBoxes[index]; }
    mountedSystems.delete(row);
  }
  rendererDiv.style.height = `${scoreLayout.height}px`;
  const newRow = systemForNote(scoreLayout, anchor);
  const nextScrollTop = newRow >= 0 ? scrollTop + (newRow - oldRow) * STAFF_GAP : scrollTop;
  if (nextScrollTop !== scrollTop) editorAreaDiv.scrollTop = nextScrollTop;
  scoreProfileEnd("durationReflow", profileStart, { systemsReflowed, systemsRemounted });
  renderVisibleSystems({ scrollTop: nextScrollTop, rendererTop, height });
}
function scheduleVisibleSystems() {
  if (systemScrollFrame !== null) return;
  systemScrollFrame = window.requestAnimationFrame(() => {
    systemScrollFrame = null;
    if (rendererDiv?.isConnected) renderVisibleSystems();
  });
}

function scrollNoteIntoView(index, { behavior = "smooth" } = {}) {
  if (!editorAreaDiv || !rendererDiv || index < 0) return;
  const row = scoreLayout && systemForNote(scoreLayout, index);
  if (row == null || row < 0) return;

  if (noteScrollFrame !== null) window.cancelAnimationFrame(noteScrollFrame);
  const root = midiRoot;
  noteScrollFrame = window.requestAnimationFrame(() => {
    noteScrollFrame = null;
    if (midiRoot !== root || !editorAreaDiv || !rendererDiv) return;
    const latestBox = renderedNoteBoxes[index] || { y: row * STAFF_GAP + STAFF_TOP, h: STAFF_GAP };

    const margin = 36;
    const targetTop = rendererDiv.offsetTop + latestBox.y - margin;
    const targetBottom = rendererDiv.offsetTop + latestBox.y + latestBox.h + margin;
    const viewTop = editorAreaDiv.scrollTop;
    const viewBottom = viewTop + editorAreaDiv.clientHeight;

    if (targetTop < viewTop) {
      editorAreaDiv.scrollTo({ top: Math.max(0, targetTop), behavior });
    } else if (targetBottom > viewBottom) {
      editorAreaDiv.scrollTo({ top: Math.max(0, targetBottom - editorAreaDiv.clientHeight), behavior });
    }
  });
}

function makeVexNote(entry, index) {
  if (entry?.rest) {
    const restNote = new VF.StaveNote({
      clef: currentClef || "treble",
      keys: ["b/4"],
      duration: String(entry.duration || "q") + "r",
    });
    return restNote;
  }

  const key = midiToVexKey(Number.isFinite(entry?.midi) ? entry.midi : 60);
  const style = null;
  const staveNote = new VF.StaveNote({
    clef: currentClef || "treble",
    keys: [key],
    duration: entry?.duration || "q",
  });

  if (key.includes("#")) {
    const accidental = new VF.Accidental("#");
    if (style && typeof accidental.setStyle === "function") accidental.setStyle(style);
    staveNote.addModifier(accidental, 0);
  }
  applyNoteStyle(staveNote, style);
  return staveNote;
}


function renderSheetMusicImpl() {
  if (!rendererDiv || !midiRoot) return;

  try {
    const hostWidth = rendererDiv.parentElement?.clientWidth || midiRoot.clientWidth || 800;
    if (systemScrollFrame !== null) { window.cancelAnimationFrame(systemScrollFrame); systemScrollFrame = null; }
    rendererDiv.innerHTML = "";
    rendererDiv.style.position = "relative";
    rendererDiv.style.width = "100%";
    renderedNotes = []; renderedNoteXs = []; renderedNoteBoxes = [];
    mountedSystems = new Map(); activeStave = null;
    scoreWidth = Math.max(360, hostWidth - 24);
    scoreStaveWidth = Math.max(320, scoreWidth - 30);
    const nextFormatWidth = Math.max(180, scoreStaveWidth - 78);
    if (!scoreLayout || nextFormatWidth !== scoreFormatWidth) {
      const layoutStart = scoreProfileStart();
      scoreLayout = createScoreLayout(currentNotesData, nextFormatWidth);
      scoreProfileEnd("layout", layoutStart);
    }
    scoreFormatWidth = nextFormatWidth;
    rendererDiv.style.height = `${scoreLayout.height}px`;
    renderVisibleSystems();

    clearRenderEventHandlers();

    rendererDiv.onpointerdown = (event) => {
      const svgRect = rendererDiv.getBoundingClientRect();
      const localX = event.clientX - svgRect.left;
      const localY = event.clientY - svgRect.top;
      let idx = -1;

      for (const i of mountedNoteIndices()) {
        const bb = renderedNoteBoxes[i];
        if (!bb) continue;
        if (localX >= bb.x - 6 && localX <= bb.x + bb.w + 6 && localY >= bb.y - 6 && localY <= bb.y + bb.h + 6) {
          idx = i;
          break;
        }
      }

      if (idx < 0) idx = closestRenderedIndexFromPoint(localX, localY);

      // Note hit-testing has priority so dragging notes near the clef still works.
      if (idx < 0 && localX <= 72) {
        clearNoteSelection();
        selectedElementType = "cleff";
        dragState = null;
        marqueeState = null;
        refreshNoteHighlights();
        syncMIDIToolbarState();
        return;
      }

      if (idx < 0) {
        clearNoteSelection();
        marqueeState = {
          startX: localX,
          startY: localY,
          el: makeMarqueeElement(),
        };
        rendererDiv.appendChild(marqueeState.el);
        if (rendererDiv.setPointerCapture && Number.isFinite(event.pointerId)) rendererDiv.setPointerCapture(event.pointerId);
        return;
      }

      const additiveSelection = event.ctrlKey || event.metaKey;
      if (additiveSelection) {
        addIndexToSelection(idx);
      } else if (event.shiftKey) {
        selectRangeToIndex(idx);
      } else if (!isIndexSelected(idx)) {
        selectSingleIndex(idx);
      } else {
        selectedNoteId = currentNotesData[idx].note.id;
        updateSelectionType();
      }

      const selected = currentNotesData[idx];
      previewNoteEntry(selected);
      if (!event.shiftKey && !additiveSelection && selected && !selected.rest && Number.isFinite(selected.midi)) {
        const dragIndices = getSelectedIndices().filter((noteIndex) => {
          const note = currentNotesData[noteIndex];
          return note && !note.rest && Number.isFinite(note.midi);
        });
        const indices = dragIndices.length ? dragIndices : [idx];
        dragState = {
          indices,
          startY: event.clientY,
          startMidis: new Map(indices.map((noteIndex) => [noteIndex, currentNotesData[noteIndex].midi])),
        };
        if (rendererDiv.setPointerCapture && Number.isFinite(event.pointerId)) rendererDiv.setPointerCapture(event.pointerId);
      } else {
        dragState = null;
      }

      refreshNoteHighlights();
      syncMIDIToolbarState();
    };

    rendererDiv.onpointermove = (event) => {
      if (marqueeState) {
        const svgRect = rendererDiv.getBoundingClientRect();
        const localX = event.clientX - svgRect.left;
        const localY = event.clientY - svgRect.top;
        const rect = updateMarqueeElement(marqueeState, localX, localY);
        setSelectionFromIndices(indicesInsideRect(rect));
        return;
      }

      if (!dragState) return;
      let changed = false;
      let lastMidi = null;
      for (const noteIndex of dragState.indices || []) {
        const note = currentNotesData[noteIndex];
        const startMidi = dragState.startMidis?.get(noteIndex);
        if (!note || note.rest || !Number.isFinite(startMidi)) continue;
        const newMidi = midiFromY(startMidi, event.clientY - dragState.startY);
        if (newMidi !== note.midi) {
          note.midi = newMidi;
          lastMidi = newMidi;
          changed = true;
        }
      }
      if (changed) {
        dragState.changed = true;
        pendingDragMidi = lastMidi;
        scheduleDragRender();
      }
    };

    const finishDragOrMarquee = () => {
      if (marqueeState) {
        marqueeState.el?.remove?.();
        marqueeState = null;
        refreshNoteHighlights();
        syncMIDIToolbarState();
        return;
      }
      if (dragRenderFrame !== null) {
        window.cancelAnimationFrame(dragRenderFrame);
        dragRenderFrame = null;
        if (pendingDragMidi !== null && statusDiv) {
          const count = getSelectedIndices().length;
          statusDiv.innerHTML = `<p style=\"color:#333;\">Moved ${count > 1 ? `${count} notes` : `selected note to ${midiToVexKey(pendingDragMidi)}`}.</p>`;
        }
        pendingDragMidi = null;
      }
      if (dragState) {
        try {
          const changes = dragState.indices.filter(index => currentNotesData[index].midi !== dragState.startMidis.get(index)).map(index => ({ note: currentNotesData[index].note, pitch: currentNotesData[index].midi }));
          if (changes.length) { midiHistory.edit(changes, selectionSnapshot()); syncMidiDirty(); }
        }
        catch (err) { for (const [index, pitch] of dragState.startMidis) currentNotesData[index].midi = pitch; reportMidiEditError(err); }
      }
      const affected = dragState?.changed ? dragState.indices : null;
      dragState = null;
      if (affected) invalidateNoteSystems(affected);
    };

    rendererDiv.onpointerup = finishDragOrMarquee;
    rendererDiv.onpointerleave = finishDragOrMarquee;
    rendererDiv.onpointercancel = finishDragOrMarquee;
  } catch (err) {
    console.warn("Failed to render MIDI sheet music:", err);
    if (statusDiv) {
      statusDiv.innerHTML = `<p style='color:#b00020;'>Render error: ${err?.message || err}</p>`;
    }
  }
}

function renderSheetMusic() { return measureMidiActivation("midi:renderSheetMusic", renderSheetMusicImpl); }

function insertNote(midi = null, duration = "q") {
  const baseMidi = selectedNoteIndex >= 0 && currentNotesData[selectedNoteIndex] && !currentNotesData[selectedNoteIndex].rest
    ? currentNotesData[selectedNoteIndex].midi
    : 60;
  const nextMidi = midi !== null && Number.isFinite(Number(midi)) ? Number(midi) : baseMidi;
  const nextDuration = DURATION_VALUES.has(duration) ? duration : "q";

  const anchor = viewportAnchor();
  const followEdit = noteIsVisible(selectedNoteIndex);
  let note;
  try { note = midiHistory.insert(currentNotesData[selectedNoteIndex]?.note, Math.round(nextMidi), durationTicks(nextDuration), selectionSnapshot()); }
  catch (err) { reportMidiEditError(err); return; }
  const rank = midiDocument.noteOrder.rank(note);
  updateStructureView(rank, 0, [note], anchor);
  restoreSelection({ ids: [note.id], primary: note.id, anchor: note.id });
  refreshNoteHighlights();
  if (followEdit) scrollNoteIntoView(selectedNoteIndex);
  syncMidiDirty();
  syncMIDIToolbarState();
}

function insertRest() {
  reportMidiEditError(new Error("Rest insertion is unavailable because it would move existing MIDI events."));
}

function deleteSelectedNotes() {
  const indices = getSelectedIndices();
  if (!indices.length) return;

  if (playbackState.status !== "stopped") {
    stopPlayback({ resetIndex: false, rerender: false });
  }

  const anchor = viewportAnchor();
  const followEdit = indices.some(index => noteIsVisible(index));
  const beforeSelection = selectionSnapshot();
  const deletedIds = new Set(indices.map(index => currentNotesData[index].note.id));
  const firstDeleted = indices[0];
  let nextIndex = firstDeleted;
  while (nextIndex < currentNotesData.length && deletedIds.has(currentNotesData[nextIndex].note.id)) nextIndex += 1;
  if (nextIndex === currentNotesData.length) {
    nextIndex = firstDeleted - 1;
    while (nextIndex >= 0 && deletedIds.has(currentNotesData[nextIndex].note.id)) nextIndex -= 1;
  }
  const next = currentNotesData[nextIndex]?.note.id;
  const afterSelection = { ids: next === undefined ? [] : [next], primary: next ?? null, anchor: next ?? null };
  try { midiHistory.edit(indices.map(index => ({ note: currentNotesData[index].note, delete: true })), beforeSelection, afterSelection); }
  catch (err) { reportMidiEditError(err); return; }
  const runs = [];
  for (const index of indices) {
    const last = runs.at(-1);
    if (last && last.at + last.removed === index) last.removed += 1;
    else runs.push({ at: index, removed: 1 });
  }
  if (midiDocument.noteOrder.count(scoreTrack) > 0 && incrementalBatchIsPractical(runs)) {
    runs.reverse();
    runs.forEach((run, i) => updateStructureView(run.at, run.removed, [], i === runs.length - 1 ? anchor : null, { deferRender: i !== runs.length - 1 }));
    restoreSelection(afterSelection); refreshNoteHighlights();
  } else {
    restoreSelection(afterSelection); rebuildScoreView(); renderSheetMusic(); restoreViewportAnchor(anchor);
  }
  if (followEdit && selectedNoteIndex >= 0) scrollNoteIntoView(selectedNoteIndex);
  syncMidiDirty();
  syncMIDIToolbarState();
  if (statusDiv) {
    const count = indices.length;
    statusDiv.textContent = "Deleted " + (count > 1 ? count + " notes" : "selected note") + ".";
  }
}

function setSelectedDuration(duration) {
  if (!DURATION_VALUES.has(duration)) return;
  const indices = getSelectedIndices();
  if (!indices.length) return;
  try {
    const changed = midiHistory.edit(indices.map(index => ({ note: currentNotesData[index].note, duration: durationTicks(duration) })), selectionSnapshot());
    if (!changed) return;
  } catch (err) { reportMidiEditError(err); return; }
  for (const index of indices) {
    const existing = currentNotesData[index];
    if (existing) existing.duration = duration;
  }
  updateDurationSystems(indices);
  syncMidiDirty();
  syncMIDIToolbarState();
}

function setClef(nextClef) {
  const allowed = new Set(["treble", "bass", "alto", "tenor"]);
  if (!allowed.has(nextClef)) return;
  currentClef = nextClef;
  renderSheetMusic();
  syncMIDIToolbarState();
}

function openMelodyRecorder() {
  if (!melodyCaptureHost || !melodyPreviewHost) return;
  melodyCaptureHost.innerHTML = "";
  melodyCaptureHost.style.cssText = "border-top:1px solid #ddd;padding:12px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#fbfbfb;";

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

  melodyCaptureHost.append(startBtn, stopBtn, closeBtn, status);

  startBtn.addEventListener("click", async () => {
    try {
      melodyPreviewHost.innerHTML = "";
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
    melodyCaptureHost.innerHTML = "";
    melodyPreviewHost.innerHTML = "";
  });
}

function showMelodyPreview(frames) {
  const notes = framesToQuantizedNotes(frames, { tempoBpm: playbackTempoBpm, gridBeats: 1 });
  melodyPreview = createMelodyPreviewPanel(melodyPreviewHost, {
    onInsert: ({ notes: editedNotes, replace }) => insertRecordedMelody(editedNotes, { replace }),
    onClose: () => { melodyPreviewHost.innerHTML = ""; },
  });
  melodyPreview.render(notes);
  if (statusDiv) {
    statusDiv.innerHTML = notes.length
      ? "<p style='color:#2e7d32;'>Detected melody notes are ready to review.</p>"
      : "<p style='color:#7a4b00;'>No clear monophonic notes were detected. Try a steadier hummed or whistled line.</p>";
  }
}

function insertRecordedMelody() {
  reportMidiEditError(new Error("Melody insertion is unavailable until it can preserve existing MIDI events."));
}

function handleMIDIAction(callbackKey) {
  if (!callbackKey) return;
  if (callbackKey === "midiInsertNote") {
    insertNote();
    return;
  }
  if (callbackKey === "midiInsertRest") {
    insertRest();
    return;
  }
  if (callbackKey === "midiDurationWhole") {
    setSelectedDuration("w");
    return;
  }
  if (callbackKey === "midiDurationHalf") {
    setSelectedDuration("h");
    return;
  }
  if (callbackKey === "midiDurationQuarter") {
    setSelectedDuration("q");
    return;
  }
  if (callbackKey === "midiDurationEighth") {
    setSelectedDuration("8");
    return;
  }
  if (callbackKey === "midiCleffTreble") {
    setClef("treble");
    return;
  }
  if (callbackKey === "midiCleffBass") {
    setClef("bass");
    return;
  }
  if (callbackKey === "midiCleffAlto") {
    setClef("alto");
    return;
  }
  if (callbackKey === "midiCleffTenor") {
    setClef("tenor");
    return;
  }
  if (callbackKey === "midiRecordMelody") {
    openMelodyRecorder();
    return;
  }
  if (callbackKey === "midiPlayScore") {
    window.NodevisionMIDITools?.play?.();
    return;
  }
  if (callbackKey === "midiPauseScore") {
    window.NodevisionMIDITools?.pause?.();
    return;
  }
  if (callbackKey === "midiRestartScore") {
    window.NodevisionMIDITools?.restart?.();
    return;
  }
}

function syncMIDIToolbarState(extraState = {}) {
  if (activeMidiInstance !== instanceToken) return;
  const profileStart = scoreProfileStart();
  updateSelectionType();
  const selected = selectedNoteIndex >= 0 ? currentNotesData[selectedNoteIndex] : null;
  const selectedType = selectedElementType || (selected ? (selected.rest ? "rest" : "note") : null);
  const next = {
    ...extraState,
    currentMode: "MIDIediting",
    activeActionHandler: handleMIDIAction,
    midiHasSelection: Boolean(selectedType),
    midiSelectedType: selectedType,
    midiSelectionCount: getSelectedIndices().length,
    midiTempoBpm: playbackTempoBpm,
  };
  const current = window.NodevisionState;
  if (!current || Object.entries(next).some(([key, value]) => current[key] !== value)) updateToolbarState(next, { rebuildDropdowns: false });

  if (durationSelectEl && selected && DURATION_VALUES.has(selected.duration) && durationSelectEl.value !== selected.duration) {
    durationSelectEl.value = selected.duration;
  }
  scoreProfileEnd("toolbarSelection", profileStart);
}

function registerMIDIHotkeys(filePath) {
  const normalizedPath = normalizeNotebookRelativePath(filePath);
  if (keydownHandler) {
    document.removeEventListener("keydown", keydownHandler);
  }

  keydownHandler = (e) => {
    const target = e.target;
    const key = String(e.key || "").toLowerCase();
    if (!(key === "delete" || key === "backspace" || ((e.ctrlKey || e.metaKey) && (key === "z" || key === "y" || key === "s")))) return;
    if (activeMidiInstance !== instanceToken || !midiRoot?.isConnected || window.NodevisionState?.currentMode !== "MIDIediting" || !midiRoot.getClientRects().length) return;
    if (target?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
    if (target instanceof Element && target !== document.body && !midiRoot.contains(target)) return;

    if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === "z" || key === "y")) {
      if (dragState || !midiHistory) return;
      const redo = key === "y" || e.shiftKey;
      if (redo ? !midiHistory.canRedo : !midiHistory.canUndo) return;
      e.preventDefault();
      try {
        stopPlayback({ resetIndex: false });
        const anchor = viewportAnchor();
        const selection = redo ? midiHistory.redo() : midiHistory.undo();
        const replay = midiHistory.lastReplay;
        const pitchOnly = replay?.from.every((state, i) => {
          const target = replay.to[i];
          return state.onTick === target.onTick && state.offTick === target.offTick && state.onDeleted === target.onDeleted && state.offDeleted === target.offDeleted;
        });
        const splices = structuralReplaySplices(replay, midiDocument.noteOrder, scoreTrack);
        const sameNotes = replay?.from.every((state, i) => {
          const target = replay.to[i];
          return state.onTick === target.onTick && state.onDeleted === target.onDeleted && state.offDeleted === target.offDeleted;
        });
        if (sameNotes) {
          const indices = replay.to.map(state => midiDocument.noteOrder.rank(state.note)).filter(index => index >= 0);
          for (const index of indices) {
            currentNotesData[index].midi = currentNotesData[index].note.on.data[1];
            currentNotesData[index].duration = notationDuration(currentNotesData[index].note);
          }
          restoreSelection(selection);
          if (pitchOnly) invalidateNoteSystems(indices); else updateDurationSystems(indices);
          refreshNoteHighlights();
        } else if (splices && incrementalBatchIsPractical(splices)) {
          splices.forEach((splice, i) => updateStructureView(splice.at, splice.removed, splice.inserted, i === splices.length - 1 ? anchor : null, { deferRender: i !== splices.length - 1 }));
          restoreSelection(selection); refreshNoteHighlights();
        } else {
          restoreSelection(selection); rebuildScoreView(); renderSheetMusic(); restoreViewportAnchor(anchor);
        }
        syncMidiDirty(); syncMIDIToolbarState();
      } catch (err) { reportMidiEditError(err); }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && key === "s") {
      e.preventDefault();
      saveMIDIFile(normalizedPath).catch(reportMidiEditError);
      return;
    }

    if (key === "delete" || key === "backspace") {
      if (getSelectedIndices().length) {
        e.preventDefault();
        deleteSelectedNotes();
      }
    }
  };

  document.addEventListener("keydown", keydownHandler);
}

const getEditorMIDI = () => {
  if (!midiDocument) throw new Error("No MIDI document is loaded.");
  return serializeMidiDocument(midiDocument);
};

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer || new ArrayBuffer(0));
  let binary = "";
  const chunkSize = 0x1000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

const saveMIDIFile = async (path, { notify = true } = {}) => {
  const targetPath = path || currentFilePath || window.currentActiveFilePath || window.selectedFilePath;
  if (!targetPath) throw new Error("Failed to save MIDI file: no target path.");

  const savingDocument = midiDocument;
  const savingHistory = midiHistory;
  const savingRevision = savingHistory?.revision;
  const midiContent = getEditorMIDI();
  if (!(midiContent instanceof ArrayBuffer)) {
    throw new Error("Failed to save MIDI file: editor content is missing.");
  }

  const base64 = arrayBufferToBase64(midiContent);
  const res = await fetch("/api/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      path: targetPath,
      content: base64,
      encoding: "base64",
      mimeType: "audio/midi",
    }),
  });

  const text = await res.text().catch(() => "");
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = text;
  }
  if (!res.ok || !payload?.success) {
    const msg = payload?.error || (typeof payload === "string" && payload.trim() ? payload : null) || `Save failed (${res.status})`;
    throw new Error(msg);
  }
  console.log("Saved MIDI file:", targetPath);
  savingHistory?.markSaved(savingRevision);
  if (midiDocument === savingDocument && midiHistory === savingHistory) syncMidiDirty();
  if (notify) notifyFileSaved(targetPath);
};

function midiToFrequency(midi) {
  const m = clampNumber(midi, 0, 127, 60);
  return 440 * Math.pow(2, (m - 69) / 12);
}

function durationToBeats(duration) {
  if (!duration) return 1;
  if (duration === "w") return 4;
  if (duration === "h") return 2;
  if (duration === "q") return 1;
  if (duration === "8") return 0.5;
  return 1;
}

function stopNotePreview() {
  try {
    if (notePreviewState.osc) notePreviewState.osc.stop();
  } catch {}
  try {
    notePreviewState.gain?.disconnect?.();
  } catch {}
  notePreviewState.osc = null;
  notePreviewState.gain = null;
}

function previewNoteEntry(entry, { durationMs = 240 } = {}) {
  if (entry?.rest || !Number.isFinite(entry?.midi)) return;

  try {
    const ctx = ensureAudio();
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    stopNotePreview();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const end = now + Math.max(0.04, durationMs / 1000);

    osc.type = "sine";
    osc.frequency.value = midiToFrequency(entry.midi);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.01);
    gain.gain.linearRampToValueAtTime(0, Math.max(now + 0.03, end - 0.02));
    osc.connect(gain).connect(ctx.destination);
    notePreviewState.osc = osc;
    notePreviewState.gain = gain;
    osc.onended = () => {
      if (notePreviewState.osc === osc) {
        notePreviewState.osc = null;
        notePreviewState.gain = null;
      }
      try { gain.disconnect(); } catch {}
    };
    osc.start(now);
    osc.stop(end);
  } catch (err) {
    console.warn("MIDI note preview failed:", err);
  }
}

function stopPlayback({ resetIndex = false, rerender = true } = {}) {
  const previousActiveIndex = playbackState.activeIndex;
  if (playbackState.timeoutId) {
    clearTimeout(playbackState.timeoutId);
    playbackState.timeoutId = null;
  }
  try {
    if (playbackState.osc) playbackState.osc.stop();
  } catch {}
  playbackState.osc = null;
  if (resetIndex) playbackState.index = 0;
  playbackState.remainingMs = 0;
  playbackState.currentEntry = null;
  playbackState.noteStartedAt = 0;
  playbackState.noteDurationMs = 0;
  playbackState.activeIndex = -1;
  playbackState.status = "stopped";
  if (previousActiveIndex >= 0 && rendererDiv?.isConnected) updatePlaybackHighlight(previousActiveIndex);
}

function ensureAudio() {
  if (playbackState.ctx) return playbackState.ctx;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) throw new Error("Web Audio is not supported in this environment.");
  playbackState.ctx = new Ctx();
  playbackState.gain = playbackState.ctx.createGain();
  playbackState.gain.gain.value = 0.15;
  playbackState.gain.connect(playbackState.ctx.destination);
  return playbackState.ctx;
}

function scheduleNextNote({ resumeCurrent = false } = {}) {
  const notes = Array.isArray(currentNotesData) ? currentNotesData : [];
  if (playbackState.index < 0) playbackState.index = 0;
  if (playbackState.index >= notes.length) {
    stopPlayback({ resetIndex: true });
    if (statusDiv) statusDiv.textContent = "Playback finished.";
    syncMIDIToolbarState();
    return;
  }

  const entry = notes[playbackState.index];
  setPlaybackActiveIndex(entry?.rest || !Number.isFinite(entry?.midi) ? -1 : playbackState.index);
  scrollNoteIntoView(playbackState.index, { behavior: "auto" });
  const bpm = clampNumber(playbackTempoBpm, 20, 400, 120);
  const beatSeconds = 60 / bpm;
  const beats = durationToBeats(entry?.duration);
  const durationMs = Math.max(50, Math.round(beatSeconds * beats * 1000));

  playbackState.currentEntry = entry;
  playbackState.noteStartedAt = performance.now();
  const playMs = Math.max(0, resumeCurrent ? playbackState.remainingMs : durationMs);
  playbackState.noteDurationMs = playMs;

  if (!resumeCurrent) {
    playbackState.remainingMs = durationMs;
  }

  if (entry?.rest || !Number.isFinite(entry?.midi)) {
    playbackState.timeoutId = setTimeout(() => {
      playbackState.index += 1;
      scheduleNextNote();
    }, playMs);
    return;
  }

  const ctx = ensureAudio();
  if (ctx.state === "suspended") {
    ctx.resume().catch(() => {});
  }

  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.value = midiToFrequency(entry.midi);
  osc.connect(playbackState.gain);
  playbackState.osc = osc;
  const now = ctx.currentTime;
  osc.start(now);
  osc.stop(now + playMs / 1000);

  playbackState.timeoutId = setTimeout(() => {
    playbackState.index += 1;
    scheduleNextNote();
  }, playMs);
}

function getSelectedPlaybackStartIndex() {
  const indices = getSelectedIndices();
  return indices.length ? indices[0] : -1;
}

function startPlaybackFromIndex(index) {
  const notes = Array.isArray(currentNotesData) ? currentNotesData : [];
  if (!notes.length) {
    stopPlayback({ resetIndex: true });
    syncMIDIToolbarState();
    return;
  }

  const startIndex = Math.max(0, Math.min(notes.length - 1, Math.floor(Number(index) || 0)));
  stopPlayback({ resetIndex: false, rerender: false });
  playbackState.index = startIndex;
  playbackState.status = "playing";
  scheduleNextNote();
  syncMIDIToolbarState();
}

function playScore() {
  const selectedStart = getSelectedPlaybackStartIndex();
  if (selectedStart >= 0) {
    startPlaybackFromIndex(selectedStart);
    return;
  }

  if (playbackState.status === "playing") return;
  const wasPaused = playbackState.status === "paused";
  playbackState.status = "playing";
  if (wasPaused) scheduleNextNote({ resumeCurrent: true });
  else {
    if (playbackState.index < 0) playbackState.index = 0;
    scheduleNextNote();
  }
  syncMIDIToolbarState();
}

function restartScore() {
  startPlaybackFromIndex(0);
}

function pauseScore() {
  if (playbackState.status !== "playing") return;
  if (playbackState.timeoutId) {
    clearTimeout(playbackState.timeoutId);
    playbackState.timeoutId = null;
  }
  try {
    if (playbackState.osc) playbackState.osc.stop();
  } catch {}
  playbackState.osc = null;

  const elapsed = performance.now() - (playbackState.noteStartedAt || 0);
  playbackState.remainingMs = Math.max(0, (playbackState.noteDurationMs || 0) - elapsed);
  playbackState.status = "paused";
  setPlaybackActiveIndex(-1);
  syncMIDIToolbarState();
}

function setTempo(bpm) {
  playbackTempoBpm = clampNumber(bpm, 20, 400, 120);
  if (activeMidiInstance === instanceToken) updateToolbarState({ midiTempoBpm: playbackTempoBpm });
}

async function renderEditor(filePath, container) {
  const foreground = !window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(container);
  let needsForegroundLayout = !foreground;
  if (foreground) {
    activeMidiInstance = instanceToken;
    window.getEditorMIDI = getEditorMIDI;
    window.saveMIDIFile = saveMIDIFile;
  }
  if (!container) throw new Error("Container required");
  activeMidiCleanup?.();
  if (keydownHandler) document.removeEventListener("keydown", keydownHandler);
  if (resizeHandler) window.removeEventListener("resize", resizeHandler);
  keydownHandler = null; resizeHandler = null;
  const generation = ++midiRenderGeneration;
  container.innerHTML = "";
  const normalizedPath = normalizeNotebookRelativePath(filePath);
  currentFilePath = normalizedPath;
  currentMidiBuffer = null;
  currentNotesData = [];
  midiDocument = null;
  midiHistory = null;
  if (systemScrollFrame !== null) { window.cancelAnimationFrame(systemScrollFrame); systemScrollFrame = null; }
  scoreLayout = null; mountedSystems = new Map();
  clearNoteSelection();
  dragState = null;
  marqueeState = null;
  currentClef = "treble";
  midiIsDirty = false;
  playbackTempoBpm = clampNumber(playbackTempoBpm, 20, 400, 120);
  stopPlayback({ resetIndex: true });

  if (foreground) {
    window.NodevisionState.currentMode = "MIDIediting";
    window.NodevisionState.activeActionHandler = handleMIDIAction;
  }
  const midiTools = {
    play: playScore,
    pause: pauseScore,
    restart: restartScore,
    stop: () => stopPlayback({ resetIndex: true }),
    setTempo,
    getTempo: () => playbackTempoBpm,
    insertMidiNote: (midi, duration = durationSelectEl?.value || "q") => insertNote(midi, duration),
    status: () => ({ ...playbackState, tempoBpm: playbackTempoBpm }),
  };
  if (foreground) window.NodevisionMIDITools = midiTools;
  syncMIDIToolbarState(foreground ? { fileIsDirty: false } : {});

  const wrapper = document.createElement("div");
  wrapper.id = "midi-editor-root";
  wrapper.style.display = "flex";
  wrapper.style.flexDirection = "column";
  wrapper.style.height = "100%";
  wrapper.style.width = "100%";
  container.appendChild(wrapper);
  midiRoot = wrapper;

  const hostContext = {
    isActive: () => activeMidiInstance === instanceToken && midiRoot === wrapper && generation === midiRenderGeneration,
    isDirty: () => Boolean(midiHistory?.dirty),
    deactivate: () => {
      if (activeMidiInstance !== instanceToken) return;
      if (!midiDocument) needsForegroundLayout = true;
      if (dragRenderFrame !== null) window.cancelAnimationFrame(dragRenderFrame);
      dragRenderFrame = null;
      pendingDragMidi = null;
      if (dragState) {
        const indices = dragState.changed ? dragState.indices : null;
        for (const [index, pitch] of dragState.startMidis) if (currentNotesData[index]) currentNotesData[index].midi = pitch;
        dragState = null;
        if (indices) invalidateNoteSystems(indices);
      }
      marqueeState?.el?.remove?.();
      marqueeState = null;
      stopPlayback({ resetIndex: false, rerender: false });
      stopNotePreview();
      activeMidiInstance = null;
      if (window.NodevisionMIDITools === midiTools) delete window.NodevisionMIDITools;
      if (window.NodevisionState?.activeActionHandler === handleMIDIAction) window.NodevisionState.activeActionHandler = null;
    },
    activate: (extraState = {}) => measureMidiActivation("midi:activate", () => {
      if (midiRoot !== wrapper || generation !== midiRenderGeneration) return false;
      activeMidiInstance = instanceToken;
      window.getEditorMIDI = getEditorMIDI;
      window.saveMIDIFile = saveMIDIFile;
      window.NodevisionMIDITools = midiTools;
      if (needsForegroundLayout && midiDocument) {
        const hostWidth = rendererDiv?.parentElement?.clientWidth || midiRoot.clientWidth || 800;
        if (Math.max(360, hostWidth - 24) !== scoreWidth) renderSheetMusic();
        else renderVisibleSystems();
      }
      needsForegroundLayout = false;
      midiIsDirty = Boolean(midiHistory?.dirty);
      syncMIDIToolbarState({ ...extraState, fileIsDirty: midiIsDirty });
      return true;
    }),
  };
  container.__nvMidiEditorContext = hostContext;

  const controls = document.createElement("div");
  controls.style.cssText = "height:56px;border-bottom:1px solid #ccc;padding:8px;display:flex;gap:8px;align-items:center;";
  wrapper.appendChild(controls);

  const insertNoteBtn = document.createElement("button");
  insertNoteBtn.type = "button";
  insertNoteBtn.textContent = "Insert Note";
  insertNoteBtn.addEventListener("click", insertNote);
  controls.appendChild(insertNoteBtn);

  const insertRestBtn = document.createElement("button");
  insertRestBtn.type = "button";
  insertRestBtn.textContent = "Insert Rest";
  insertRestBtn.addEventListener("click", insertRest);
  controls.appendChild(insertRestBtn);

  const recordMelodyBtn = document.createElement("button");
  recordMelodyBtn.type = "button";
  recordMelodyBtn.textContent = "Record Melody";
  recordMelodyBtn.addEventListener("click", openMelodyRecorder);
  controls.appendChild(recordMelodyBtn);

  const durationSelect = document.createElement("select");
  durationSelect.title = "Selected duration";
  durationSelect.innerHTML = `
    <option value="w">Whole</option>
    <option value="h">Half</option>
    <option value="q" selected>Quarter</option>
    <option value="8">Eighth</option>
  `;
  durationSelect.addEventListener("change", () => {
    setSelectedDuration(durationSelect.value);
  });
  controls.appendChild(durationSelect);
  durationSelectEl = durationSelect;

  const saveBtn = document.createElement("button");
  saveBtn.type = "button";
  saveBtn.textContent = "Save";
  saveBtn.addEventListener("click", async () => {
    try {
      await saveMIDIFile(normalizedPath);
      if (statusDiv) statusDiv.innerHTML = "<p style='color:green;'>Saved.</p>";
    } catch (err) {
      console.error(err);
      alert(`Failed to save: ${err?.message || err}`);
    }
  });
  controls.appendChild(saveBtn);

  const controlsHint = document.createElement("div");
  controlsHint.style.cssText = "font:12px monospace;color:#555;";
  controlsHint.textContent = "Click note to select, Delete/Backspace to delete selected notes, drag selected note up/down to change pitch.";
  controls.appendChild(controlsHint);

  const editorArea = document.createElement("div");
  editorArea.id = "midi-editing-area";
  editorAreaDiv = editorArea;
  editorArea.style.flex = "1";
  editorArea.style.overflow = "auto";
  editorArea.style.padding = "12px";
  editorArea.addEventListener("scroll", scheduleVisibleSystems, { passive: true });
  wrapper.appendChild(editorArea);

  rendererDiv = document.createElement("div");
  rendererDiv.id = "vf-renderer";
  editorArea.appendChild(rendererDiv);

  statusDiv = document.createElement("div");
  statusDiv.id = "midi-status";
  statusDiv.style.marginTop = "1em";
  statusDiv.textContent = "Loading MIDI file…";
  editorArea.appendChild(statusDiv);

  melodyCaptureHost = document.createElement("div");
  melodyCaptureHost.id = "midi-melody-capture";
  editorArea.appendChild(melodyCaptureHost);

  melodyPreviewHost = document.createElement("div");
  melodyPreviewHost.id = "midi-melody-preview";
  editorArea.appendChild(melodyPreviewHost);

  // GraphicalEditor invokes the returned cleanup when this host is replaced.
  const operation = beginMidiLoad("editor");
  const loadController = new AbortController();
  const cleanup = () => {
    loadController.abort();
    if (midiRoot !== wrapper || generation !== midiRenderGeneration) return;
    if (container.__nvMidiEditorContext === hostContext) delete container.__nvMidiEditorContext;
    if (activeMidiInstance === instanceToken) activeMidiInstance = null;
    midiRenderGeneration += 1;
    activeMidiCleanup = null;
    stopPlayback({ resetIndex: true, rerender: false });
    const audioContext = playbackState.ctx;
    playbackState.ctx = null; playbackState.gain = null;
    if (audioContext && audioContext.state !== "closed") audioContext.close().catch(() => {});
    try { notePreviewState.osc?.stop(); } catch {}
    notePreviewState.osc = null;
    try { notePreviewState.gain?.disconnect(); } catch {}
    notePreviewState.gain = null;
    melodyRecorder?.stop?.(); melodyRecorder = null;
    melodyPreview?.destroy?.(); melodyPreview = null;
    if (dragRenderFrame !== null) window.cancelAnimationFrame(dragRenderFrame);
    if (systemScrollFrame !== null) window.cancelAnimationFrame(systemScrollFrame);
    if (noteScrollFrame !== null) window.cancelAnimationFrame(noteScrollFrame);
    dragRenderFrame = null; systemScrollFrame = null; noteScrollFrame = null;
    editorArea.removeEventListener("scroll", scheduleVisibleSystems);
    if (keydownHandler) document.removeEventListener("keydown", keydownHandler);
    if (resizeHandler) window.removeEventListener("resize", resizeHandler);
    keydownHandler = null; resizeHandler = null;
    clearRenderEventHandlers();
    if (window.NodevisionMIDITools === midiTools) delete window.NodevisionMIDITools;
    if (window.NodevisionState?.activeActionHandler === handleMIDIAction) window.NodevisionState.activeActionHandler = null;
    currentMidiBuffer = null; midiDocument = null; midiHistory = null;
    currentNotesData = []; scoreTrack = null; scoreLayout = null;
    renderedNotes = []; renderedNoteXs = []; renderedNoteBoxes = []; mountedSystems.clear();
    activeStave = null; dragState = null; marqueeState = null;
    clearNoteSelection();
    midiRoot = null; rendererDiv = null; editorAreaDiv = null; statusDiv = null;
    durationSelectEl = null; melodyCaptureHost = null; melodyPreviewHost = null;
  };
  activeMidiCleanup = cleanup;
  hostContext.destroy = cleanup;

  try {
    const buffer = await fetchMidiFile(toNotebookAssetUrl(normalizedPath), { signal: loadController.signal, operation });
    if (generation !== midiRenderGeneration || midiRoot !== wrapper || !container.isConnected || !container.contains(wrapper)) { cleanup(); return; }
    currentMidiBuffer = buffer;
    try {
      operation?.record("parse-start");
      currentNotesData = extractNotesForEditor(currentMidiBuffer);
      operation?.record("parse-and-indexes");
      renderSheetMusic();
      operation?.record("score-mounted");
      syncMIDIToolbarState();
      statusDiv.textContent = currentNotesData.length
        ? "MIDI loaded. Insert notes, click to select, delete notes, or drag notes vertically."
        : "Empty score. Use Insert Note or the MIDI keyboard to add the first note.";
    } catch (parseErr) {
      midiDocument = null;
      throw parseErr;
    }
  } catch (err) {
    if (generation !== midiRenderGeneration || midiRoot !== wrapper || !container.isConnected || !container.contains(wrapper)) { cleanup(); return; }
    operation?.record("error", { message: err?.message || String(err) });
    const message = document.createElement("div");
    message.style.cssText = "color:red;padding:12px";
    message.textContent = `Failed to load MIDI file: ${err.message}`;
    wrapper.replaceChildren(message);
    console.error(err);
    return cleanup;
  }

  registerMIDIHotkeys(normalizedPath);

  try {
    const editorCell = container?.closest?.(".panel-cell");
    if (editorCell && activeMidiInstance === instanceToken && (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(container))) {
      operation?.record("mode-layout-start");
      await ensureMidEditorModeLayout({ editorCell, operation });
      operation?.record("mode-layout-end");
    }
  } catch (err) {
    console.warn("MIDI editor: failed to apply MIDI editor mode layout:", err);
  }

  if (generation !== midiRenderGeneration || midiRoot !== wrapper || !container.isConnected || !container.contains(wrapper)) { cleanup(); return; }
  if (resizeHandler) {
    window.removeEventListener("resize", resizeHandler);
  }
  resizeHandler = () => {
    if (!midiRoot?.isConnected) return;
    if (activeMidiInstance !== instanceToken) { needsForegroundLayout = true; return; }
    const hostWidth = rendererDiv?.parentElement?.clientWidth || midiRoot.clientWidth || 800;
    if (Math.max(360, hostWidth - 24) !== scoreWidth) renderSheetMusic();
    else if (editorAreaDiv.clientHeight !== lastViewportHeight) renderVisibleSystems();
  };
  window.addEventListener("resize", resizeHandler);




  return cleanup;
}

return { renderEditor };
}

export async function renderEditor(filePath, container) {
  if (!container) throw new Error("Container required");
  midiHostInstances.get(container)?.cleanup?.();
  const entry = { cleanup: null };
  midiHostInstances.set(container, entry);
  const cleanup = await createMidiEditorInstance().renderEditor(filePath, container);
  if (midiHostInstances.get(container) !== entry) {
    cleanup?.();
    return;
  }
  entry.cleanup = cleanup;
  return () => {
    if (midiHostInstances.get(container) === entry) midiHostInstances.delete(container);
    cleanup?.();
  };
}

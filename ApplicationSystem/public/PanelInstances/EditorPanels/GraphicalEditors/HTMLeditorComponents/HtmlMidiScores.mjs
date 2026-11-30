// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlMidiScores.mjs
// This file hydrates linked MIDI scores in an HTML editor with isolated read-only notation and playback, and releases resources on removal.
import { toNotebookAssetUrl } from '/utils/notebookPath.mjs';
import { resolveHtmlMidiScoreSource } from './HtmlMidiScoreSource.mjs';
import { validateMidiHeader } from '/utils/midiFileLoading.mjs';
import { parseMidiDocument } from '../MIDIeditorComponents/MidiDocument.mjs';
import { assertMidiScoreCompatibility } from '../MIDIeditorComponents/MidiEditorCompatibility.mjs';
import { createMidiTrackVisibility } from '../MIDIeditorComponents/MidiTrackVisibility.mjs';
import { createMidiPlaybackEngine } from '../MIDIeditorComponents/MidiPlaybackEngine.mjs';
import { renderPublishedScore } from '../MIDIeditorComponents/MidiPublishedRenderer.mjs';
import { parseScoreConfig, resolveScoreConfig } from './HtmlMidiScoreConfig.mjs';
import { openScoreProperties } from './HtmlMidiScoreProperties.mjs';

const selector = '[data-nv-midi-score]';
let playing = null;
export function installHtmlMidiScores(root, { sourcePath = '', assetUrl = toNotebookAssetUrl, editConfig = null } = {}) {
  const states = new Map();
  function remove(element) {
    const state = states.get(element); if (!state) return;
    state.abort.abort(); state.resize?.disconnect(); clearTimeout(state.timer); state.engine?.dispose();
    if (state.beforePrint) window.removeEventListener('beforeprint', state.beforePrint);
    if (state.afterPrint) window.removeEventListener('afterprint', state.afterPrint);
    if (playing === state) playing = null; states.delete(element);
  }
  async function mount(element) {
    if (states.has(element)) return;
    const state = { abort: new AbortController(), engine: null, resize: null, timer: null }; states.set(element, state);
    const shadow = element.shadowRoot || element.attachShadow({ mode: 'open' }); shadow.replaceChildren();
    const style = document.createElement('style'); style.textContent = ':host{display:block;max-width:100%;resize:horizontal;overflow:auto;border:1px solid #aaa;background:white;color:black} .score{overflow-x:auto} button{margin:4px} @media print{button,[role=status]{display:none}:host{width:100%!important;height:auto!important;min-height:0!important;max-height:none!important;max-width:none!important;resize:none;border:0;overflow:visible}.score{height:auto;overflow:visible}}';
    const controls = document.createElement('div'), play = document.createElement('button'), stop = document.createElement('button');
    play.type = stop.type = 'button'; play.textContent = 'Play'; stop.textContent = 'Stop'; play.disabled = stop.disabled = true;
    const status = document.createElement('div'); status.setAttribute('role', 'status'); status.textContent = 'Loading score…';
    const score = document.createElement('div'); score.className = 'score'; controls.append(play, stop); shadow.append(style, controls, status, score);
    try {
      const reference = element.getAttribute('data-nv-midi-score') || '';
      const path = resolveHtmlMidiScoreSource(sourcePath, reference);
      const response = await fetch(assetUrl(path), { signal: state.abort.signal, cache: 'no-store' });
      if (!response.ok) throw Error(`Could not retrieve MIDI file (HTTP ${response.status}).`);
      const buffer = await response.arrayBuffer(); validateMidiHeader(buffer);
      if (states.get(element) !== state) return;
      const doc = parseMidiDocument(buffer); assertMidiScoreCompatibility(doc);
      const sourceVisibility = createMidiTrackVisibility();
      let config, resolved;
      const mixer = { gain: track => resolved.audible(track) ? 100 / 127 : 0, subscribe: () => () => {} };
      const draw = (width = element.clientWidth || 600) => { if (states.get(element) !== state) return; try { const hidden = new Set(config.lyrics ? [] : doc.tracks); hidden.versesFor = resolved.versesFor; renderPublishedScore(score, doc, { isVisible: resolved.visible }, Math.max(200, width), hidden); status.textContent = resolved.warnings.join(' '); } catch (error) { status.textContent = `Score rendering failed: ${error.message}`; } };
      state.update = () => {
        try {
          const next = parseScoreConfig(element.getAttribute('data-nv-midi-config'));
          state.engine?.dispose(); config = next; resolved = resolveScoreConfig(config, doc, sourceVisibility);
          state.engine = createMidiPlaybackEngine({ document: () => doc, mixer, programOverride: track => resolved.program(track), trackAudible: track => resolved.audible(track), onError: error => { status.textContent = error.message; } });
          play.hidden = stop.hidden = !config.controls; play.disabled = stop.disabled = false; draw();
        } catch (error) { state.engine?.dispose(); state.engine = null; play.disabled = stop.disabled = true; status.textContent = `Score configuration unavailable: ${error.message}`; }
      };
      state.update();
      if (editConfig) { const properties = document.createElement('button'); properties.type = 'button'; properties.textContent = 'Score Properties'; controls.append(properties); properties.onclick = () => openScoreProperties({ shadow, element, doc, sourceVisibility, apply: value => editConfig(element, value) }); }
      state.beforePrint = () => draw(Math.min(700, element.parentElement?.clientWidth || element.clientWidth || 700)); state.afterPrint = () => draw();
      window.addEventListener('beforeprint', state.beforePrint); window.addEventListener('afterprint', state.afterPrint);
      play.onclick = () => { if (playing && playing !== state) playing.engine?.stop(); playing = state; state.engine?.play(); };
      stop.onclick = () => { state.engine?.stop(); if (playing === state) playing = null; };
      if (typeof ResizeObserver !== 'undefined') { state.resize = new ResizeObserver(() => { clearTimeout(state.timer); state.timer = setTimeout(draw, 120); }); state.resize.observe(element); }
    } catch (error) { if (error.name !== 'AbortError' && states.get(element) === state) status.textContent = `MIDI score unavailable: ${error.message}`; }
  }
  function scan(node) {
    if (node.nodeType !== 1) return;
    if (node.matches(selector)) mount(node);
    node.querySelectorAll(selector).forEach(mount);
  }
  scan(root);
  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') { if (record.attributeName === 'data-nv-midi-config') states.get(record.target)?.update?.(); else { remove(record.target); mount(record.target); } continue; }
      record.removedNodes.forEach(node => { for (const element of states.keys()) if (element === node || node.contains?.(element)) remove(element); });
      record.addedNodes.forEach(scan);
    }
  });
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-nv-midi-score', 'data-nv-midi-config'] });
  return () => { observer.disconnect(); for (const element of states.keys()) remove(element); };
}

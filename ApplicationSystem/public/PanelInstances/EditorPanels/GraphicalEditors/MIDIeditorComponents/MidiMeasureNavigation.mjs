// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiMeasureNavigation.mjs
// This module provides direct measure navigation for one MIDI editor by moving its existing canonical insertion cursor. It does not mutate score events, selection history or playback.
import { measureTickForNumber, measureBoundary } from './MidiMultiLayout.mjs';
import { midiKeyChanges } from './MidiKeySignatures.mjs';

export function installMeasureNavigation(wrapper, state, actions) {
  const controls = document.createElement('div'), label = document.createElement('label');
  const input = document.createElement('input'), button = document.createElement('button');
  controls.style.cssText = 'display:flex;align-items:center;gap:6px;padding:4px 12px;';
  label.textContent = 'Measure'; input.type = 'number'; input.min = '1'; input.step = '1'; input.required = true; input.style.width = '6em';
  input.dataset.midiMeasureInput = ''; button.dataset.midiMeasureGo = '';
  label.appendChild(input); button.type = 'button'; button.textContent = 'Go'; controls.append(label, button); wrapper.appendChild(controls);
  const layoutLabel = document.createElement('label'), select = document.createElement('select');
  layoutLabel.textContent = 'Layout'; select.dataset.midiScoreLayout = '';
  for (const [value, title] of [['timeline', 'Continuous'], ['systems', 'Wrapped systems']]) {
    const option = document.createElement('option'); option.value = value; option.textContent = title; select.appendChild(option);
  }
  select.value = state.scorePresentation === 'systems' ? 'systems' : 'timeline'; layoutLabel.appendChild(select); controls.appendChild(layoutLabel);
  const zoomLabel = document.createElement('label'), zoom = document.createElement('select');
  zoomLabel.textContent = 'Zoom'; zoom.dataset.midiScoreZoom = '';
  for (const value of [75, 100, 125, 150, 200]) { const option = document.createElement('option'); option.value = String(value); option.textContent = `${value}%`; zoom.appendChild(option); }
  zoom.value = String(Math.round((state.scoreZoom || 1) * 100)); zoom.disabled = select.value !== 'systems'; zoomLabel.appendChild(zoom); controls.appendChild(zoomLabel);
  select.addEventListener('change', () => {
    if (!state.midiDocument || !['timeline', 'systems'].includes(select.value)) return;
    if (select.value === 'timeline' && midiKeyChanges(state.midiDocument).some(item => item.tick > 0)) {
      select.value = 'systems';
      if (state.statusDiv) state.statusDiv.textContent = 'Continuous layout does not display key changes; use wrapped systems for this score.';
      return;
    }
    state.scorePresentation = select.value; zoom.disabled = select.value !== 'systems'; actions.renderSheetMusic(); actions.scrollCaretIntoView();
    state.midiRoot.focus({ preventScroll: true });
  });
  zoom.addEventListener('change', () => {
    const value = Number(zoom.value);
    if (!state.midiDocument || ![75, 100, 125, 150, 200].includes(value)) return;
    state.scoreZoom = value / 100; actions.renderSheetMusic(); state.midiRoot.focus({ preventScroll: true });
  });
  button.addEventListener('click', () => {
    if (!state.midiDocument || !state.scoreTrack) return;
    const number = Number(input.value), tick = measureTickForNumber(state.midiDocument, number);
    let end = 0;
    for (const track of state.midiDocument.tracks) {
      const count = state.midiDocument.noteOrder.count(track), note = count && state.midiDocument.noteOrder.range(track, count - 1, 1)[0];
      end = Math.max(end, track.endEvent?.tick || 0, note?.on.tick || 0, note?.off.tick || 0);
    }
    const last = Math.max(state.midiDocument.division * 4, end === measureBoundary(state.midiDocument, end) ? end : measureBoundary(state.midiDocument, end, true));
    if (!Number.isSafeInteger(tick) || tick >= last) { input.setCustomValidity('Enter a measure within the score.'); input.reportValidity(); input.setCustomValidity(''); return; }
    const rank = state.midiDocument.noteOrder.insertionRank({ track: state.scoreTrack, id: -1, on: { tick, order: -Infinity } });
    actions.clearNoteSelection(); state.keyboardSelection = null;
    state.insertionCursor = { ...actions.cursorSnapshotAt(rank), tick };
    actions.refreshNoteHighlights(); actions.updateInsertionCursor();
    if (state.multitrackLayout) actions.scrollCaretIntoView();
    else if (state.currentNotesData.length) actions.scrollNoteIntoView(Math.min(rank, state.currentNotesData.length - 1), { behavior: 'auto' });
    state.midiRoot.focus({ preventScroll: true });
  });
}

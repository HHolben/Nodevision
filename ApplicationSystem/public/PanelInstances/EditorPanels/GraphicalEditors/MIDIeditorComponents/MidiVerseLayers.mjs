// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiVerseLayers.mjs
// This module supplies verse selection and management controls to the existing MIDI Layers panel. Persistent operations are delegated to the owning editor's MIDI history.
import { versesForTrack } from './MidiVerses.mjs';
import { confirmWorkspace, promptWorkspace } from '../../../../ui/modals/WorkspaceDialog.mjs';
let groupSequence = 0;
export function appendMidiVerseLayers(wrapper, track, actions) {
  const group = document.createElement('fieldset'), legend = document.createElement('legend'); legend.textContent = 'Lyric verses'; group.append(legend);
  const verses = versesForTrack(track), groupName = `nv-verse-${++groupSequence}`;
  for (const [index, verse] of verses.entries()) {
    const row = document.createElement('div'), selected = document.createElement('input'), visible = document.createElement('input');
    selected.type = 'radio'; selected.name = groupName; selected.checked = actions.activeVerse(track) === verse.id;
    selected.setAttribute('aria-label', `Edit ${verse.name}`); selected.onchange = () => actions.selectVerse(track, verse.id);
    visible.type = 'checkbox'; visible.checked = verse.visible; visible.setAttribute('aria-label', `Show ${verse.name}`);
    visible.onchange = () => actions.updateVerse(track, verse.id, { visible: visible.checked });
    const label = document.createElement('span'); label.textContent = verse.name;
    const rename = document.createElement('button'); rename.type = 'button'; rename.textContent = 'Rename'; rename.setAttribute('aria-label', `Rename ${verse.name}`);
    rename.onclick = async () => { const revision = actions.revision?.(); const value = await promptWorkspace('Verse name', verse.name, { title: 'Rename verse' }); if (row.isConnected && actions.revision?.() === revision && value !== null && value.trim()) actions.updateVerse(track, verse.id, { name: value.trim() }); };
    const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Delete'; remove.disabled = verse.id === '1'; remove.setAttribute('aria-label', `Delete ${verse.name}`);
    remove.onclick = async () => { const revision = actions.revision?.(); if (await confirmWorkspace(`Delete ${verse.name} and its lyrics?`, { title: 'Delete verse', confirmText: 'Delete' }) && row.isConnected && actions.revision?.() === revision) actions.removeVerse(track, verse.id); };
    const up = document.createElement('button'), down = document.createElement('button');
    up.type = down.type = 'button'; up.textContent = '↑'; down.textContent = '↓'; up.disabled = index === 0; down.disabled = index === verses.length - 1;
    up.setAttribute('aria-label', `Move ${verse.name} up`); down.setAttribute('aria-label', `Move ${verse.name} down`);
    up.onclick = () => actions.moveVerse(track, verse.id, -1); down.onclick = () => actions.moveVerse(track, verse.id, 1);
    row.append(selected, visible, label, up, down, rename, remove); group.append(row);
  }
  const add = document.createElement('button'); add.type = 'button'; add.textContent = '+ Add Verse'; add.onclick = () => actions.addVerse(track); group.append(add); wrapper.append(group);
}
export function createMidiVerseActions(state, actions) {
  const selected = new WeakMap();
  const activeVerse = track => { const id = selected.get(track) || '1'; return versesForTrack(track).some(verse => verse.id === id) ? id : '1'; };
  function change(track, list, deletedId = null) {
    try { if (state.midiHistory.setVerses(track, list, deletedId, actions.selectionSnapshot())) { actions.syncMidiDirty(); actions.renderSheetMusic(); state.midiLayers?.refresh(); } }
    catch (error) { actions.reportMidiEditError(error); }
  }
  return {
    revision: () => state.midiHistory.revision,
    activeVerse,
    selectVerse(track, id) { selected.set(track, id); actions.selectMidiTrack(track); state.midiLyricEditor?.close(); state.midiLayers?.refresh(); },
    addVerse(track) {
      const list = versesForTrack(track); if (list.length >= 64) { actions.reportMidiEditError(Error('A track can contain at most 64 verses.')); return; }
      const id = globalThis.crypto.randomUUID(); change(track, [...list, { id, name: `Verse ${list.length + 1}`, visible: true }]); selected.set(track, id); actions.selectMidiTrack(track); state.midiLayers?.refresh();
    },
    moveVerse(track, id, offset) { const list = versesForTrack(track), index = list.findIndex(verse => verse.id === id), next = index + offset; if (index < 0 || next < 0 || next >= list.length) return; [list[index], list[next]] = [list[next], list[index]]; change(track, list); },
    updateVerse(track, id, patch) { change(track, versesForTrack(track).map(verse => verse.id === id ? { ...verse, ...patch } : verse)); },
    removeVerse(track, id) { change(track, versesForTrack(track).filter(verse => verse.id !== id), id); if (selected.get(track) === id) selected.set(track, '1'); state.midiLayers?.refresh(); },
  };
}

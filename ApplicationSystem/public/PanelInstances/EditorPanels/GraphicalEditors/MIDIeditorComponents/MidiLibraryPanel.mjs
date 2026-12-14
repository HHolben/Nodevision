// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiLibraryPanel.mjs
// This module presents browser-local MIDI instrument libraries within the existing mixer panel. Users can import selected multisample files, assign installed libraries to MIDI programs, inspect attribution, and restore synthesized fallback without editing MIDI events.
import { MIDI_INSTRUMENTS, instrumentForProgram } from './MidiInstruments.mjs';
import { midiInstrumentLibraries as libraries } from './MidiInstrumentLibraries.mjs';
import { confirmWorkspace } from '../../../../ui/modals/WorkspaceDialog.mjs';

export function createMidiLibraryPanel() {
  const details = document.createElement('details'); details.dataset.midiLibraries = '';
  const summary = document.createElement('summary'); summary.textContent = 'Instrument Libraries'; details.append(summary);
  const note = document.createElement('p'); note.textContent = 'Import one Nodevision multisample JSON manifest with its audio files. Libraries are stored in this browser. Unavailable zones use synthesized fallback. SoundFont (.sf2) is not yet supported.'; details.append(note);
  const output = document.createElement('div'); output.setAttribute('role', 'status'); details.append(output);
  const controls = document.createElement('div'); details.append(controls);
  const message = text => { output.textContent = text; };
  function importer(labelText, directory) {
    const label = document.createElement('label'); label.textContent = labelText;
    const input = document.createElement('input'); input.type = 'file'; input.multiple = true;
    if (directory) input.setAttribute('webkitdirectory', '');
    input.addEventListener('change', async () => {
      if (!input.files?.length) return;
      message('Importing instrument library…');
      try { await libraries.importFiles(input.files); message('Library imported. Choose it for an available program below.'); }
      catch (error) { message(`Import failed: ${error.message}`); }
      input.value = '';
    });
    label.append(input); details.insertBefore(label, output);
  }
  importer('Import files ', false); importer('Import folder ', true);
  let alive = true;
  function render() {
    if (!alive) return;
    controls.replaceChildren();
    const items = libraries.list();
    if (libraries.storageStatus()) message(libraries.storageStatus());
    if (!items.length) { const empty = document.createElement('p'); empty.textContent = 'No sampled libraries installed. Synthesized fallback is active.'; controls.append(empty); return; }
    for (const item of items) {
      const row = document.createElement('div');
      const text = document.createElement('span');
      text.textContent = `${item.name} — ${item.format}, ${item.location}; programs ${item.programs.map(program => program + 1).join(', ')}${item.license ? `; license: ${item.license}` : '; license not specified'}${item.attribution ? `; attribution: ${item.attribution}` : ''} `;
      const remove = document.createElement('button'); remove.type = 'button'; remove.textContent = 'Remove';
      remove.addEventListener('click', async () => {
        if (!await confirmWorkspace(`Remove ${item.name}? Active notes can finish; future notes will use fallback.`, { title: 'Remove instrument library', confirmText: 'Remove' }) || !alive || !libraries.list().some(candidate => candidate.id === item.id)) return;
        try { await libraries.remove(item.id); message('Library removed.'); } catch (error) { message(error.message); }
      });
      row.append(text, remove); controls.append(row);
    }
    const programs = [...new Set([...MIDI_INSTRUMENTS.map(item => item.programByte), ...items.flatMap(item => item.programs)])].sort((a, b) => a - b);
    for (const program of programs) {
      const label = document.createElement('label'); label.style.cssText = 'display:block;margin:4px 0';
      label.textContent = `${instrumentForProgram(program)?.name || `Program ${program + 1}`} `;
      const select = document.createElement('select'); select.dataset.midiLibraryProgram = String(program);
      select.add(new Option('Synthesized fallback', ''));
      for (const item of items.filter(item => item.programs.includes(program))) select.add(new Option(item.name, item.id));
      select.value = libraries.choice(program); select.title = libraries.status(program);
      select.addEventListener('change', async () => { try { await libraries.select(program, select.value); } catch (error) { message(error.message); render(); } });
      const status = document.createElement('small'); status.textContent = ` ${libraries.status(program)}`;
      label.append(select, status); controls.append(label);
    }
  }
  const unsubscribe = libraries.subscribe(render); libraries.ready.then(render); render();
  return { element: details, dispose() { alive = false; unsubscribe(); } };
}

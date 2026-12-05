// Nodevision/ApplicationSystem/public/Controls/SaveMappingControl.mjs
// Provide a persisted Save mapping editor inside the existing Control Mappings panel.
import { getNodevisionCommandDefinition } from '../Commands/NodevisionCommandRegistry.mjs';
import { DEFAULT_SAVE_MAPPING, saveSaveMapping } from './SaveMapping.mjs';

export function createSaveMappingControl(rows, onChange) {
  const form = document.createElement('form');
  form.className = 'nv-controls-save-mapping';
  const label = document.createElement('label'); label.textContent = 'Save shortcut ';
  const input = document.createElement('input');
  input.setAttribute('aria-label', 'Save shortcut'); input.autocomplete = 'off';
  input.value = getNodevisionCommandDefinition('editor.save')?.defaultShortcut || DEFAULT_SAVE_MAPPING;
  label.append(input);
  const save = document.createElement('button'); save.type = 'submit'; save.textContent = 'Save shortcut';
  const reset = document.createElement('button'); reset.type = 'button'; reset.textContent = 'Restore default';
  const status = document.createElement('span'); status.setAttribute('role', 'status');
  const commit = value => {
    try {
      const shortcut = saveSaveMapping(value, rows);
      const row = rows.find(item => item.id === 'editor.save');
      if (row) row.shortcuts = [shortcut];
      input.value = shortcut; status.textContent = 'Save shortcut saved in this browser.'; status.dataset.kind = 'success';
      onChange();
    } catch (error) { status.textContent = error.message || 'Unable to save shortcut.'; status.dataset.kind = 'error'; }
  };
  form.addEventListener('submit', event => { event.preventDefault(); commit(input.value); });
  reset.addEventListener('click', () => commit(DEFAULT_SAVE_MAPPING));
  form.append(label, save, reset, status);
  return form;
}

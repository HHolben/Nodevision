// Nodevision/ApplicationSystem/public/KeyboardShortcuts/ShortcutSave.js
// Install one document-level listener for the shared Save shortcut.
import { routeSaveShortcut } from './SaveShortcut.mjs';
import { loadSaveMapping, SAVE_MAPPING_KEY } from '../Controls/SaveMapping.mjs';

try { loadSaveMapping(); } catch (error) { console.warn('Unable to load Save shortcut:', error); }

const key = Symbol.for('nodevision.saveShortcutListener');
if (!document[key]) {
  document[key] = event => routeSaveShortcut(event);
  // Monaco handles many keys before they bubble; apply the configured Save mapping first.
  document.addEventListener('keydown', event => {
    if (event.target?.closest?.('.monaco-editor')) document[key](event);
  }, true);
  document.addEventListener('keydown', document[key]);
  window.addEventListener('storage', event => {
    if (event.key === SAVE_MAPPING_KEY || event.key === null) {
      try { loadSaveMapping(); } catch (error) { console.warn('Unable to load Save shortcut:', error); }
    }
  });
}

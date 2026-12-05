// Nodevision/ApplicationSystem/public/Controls/SaveMapping.mjs
// Persist the shared Save command's browser preference without changing unrelated preferences.
import { getNodevisionCommandDefinition, registerNodevisionCommand } from '../Commands/NodevisionCommandRegistry.mjs';
import { WORKSPACE_COMMANDS } from '../Commands/WorkspaceCommandDefinitions.mjs';

export const SAVE_MAPPING_KEY = 'nodevision.controlMappings';
export const DEFAULT_SAVE_MAPPING = WORKSPACE_COMMANDS.find(command => command.id === 'editor.save').defaultShortcut;

// Accept a single modified key; reject ambiguous and browser-reserved bare keys.
export function parseSaveMapping(value) {
  const parts = String(value || '').trim().toLowerCase().split('+').map(part => part.trim());
  if (parts.some(part => !part)) throw Error('Enter a shortcut such as Ctrl/Cmd+Shift+F.');
  const key = parts.pop(), modifiers = new Set(parts);
  if (!/^(?:[a-z0-9]|f(?:[1-9]|1[0-2]))$/.test(key) || modifiers.size !== parts.length ||
      parts.some(part => !['ctrl/cmd', 'ctrl', 'cmd', 'shift', 'alt'].includes(part)) ||
      (modifiers.has('ctrl/cmd') && (modifiers.has('ctrl') || modifiers.has('cmd'))) ||
      !(modifiers.has('ctrl/cmd') || modifiers.has('ctrl') || modifiers.has('cmd') || modifiers.has('alt'))) {
    throw Error('Enter one modified letter, number, or function key, such as Ctrl/Cmd+Shift+F.');
  }
  const canonical = [['ctrl/cmd','Ctrl/Cmd'],['ctrl','Ctrl'],['cmd','Cmd'],['alt','Alt'],['shift','Shift']]
    .filter(([name]) => modifiers.has(name)).map(([, label]) => label).concat(key.toUpperCase()).join('+');
  return { key, modifiers, canonical };
}

function overlaps(left, right) {
  if (left.key !== right.key) return false;
  const matches = (mapping, ctrl, meta, alt, shift) => {
    const m = mapping.modifiers, either = m.has('ctrl/cmd');
    return (either ? ctrl || meta : ctrl === m.has('ctrl') && meta === m.has('cmd')) &&
      alt === m.has('alt') && shift === m.has('shift');
  };
  for (let bits = 0; bits < 16; bits++) {
    const keys = [Boolean(bits & 1), Boolean(bits & 2), Boolean(bits & 4), Boolean(bits & 8)];
    if (matches(left, ...keys) && matches(right, ...keys)) return true;
  }
  return false;
}

export function validateSaveMapping(value, rows = []) {
  const mapping = parseSaveMapping(value);
  if (mapping.canonical === DEFAULT_SAVE_MAPPING) return mapping.canonical;
  const m = mapping.modifiers, control = m.has('ctrl/cmd') || m.has('ctrl') || m.has('cmd');
  if (control && !m.has('alt') && ((!m.has('shift') && 'acvxyzbiupwrtnlof'.includes(mapping.key)) || (m.has('shift') && 'zykcij'.includes(mapping.key)))) {
    throw Error('That shortcut is reserved for an existing editing or browser command.');
  }
  for (const row of rows) {
    if (row.id === 'editor.save') continue;
    for (const shortcut of row.shortcuts || []) {
      let other;
      try { other = parseSaveMapping(shortcut); } catch { continue; }
      if (overlaps(mapping, other)) throw Error(`That shortcut is already assigned to ${row.label || row.id}.`);
    }
  }
  return mapping.canonical;
}

function readMappings(storage) {
  const raw = storage.getItem(SAVE_MAPPING_KEY);
  if (raw === null) return {};
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw Error('Control mappings are invalid; existing settings were not changed.'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('Control mappings are invalid; existing settings were not changed.');
  return parsed;
}

function applyMapping(value) {
  const definition = getNodevisionCommandDefinition('editor.save');
  if (definition) registerNodevisionCommand({ ...definition, defaultShortcut: value });
}

export function loadSaveMapping(storage = globalThis.localStorage) {
  if (!storage) return DEFAULT_SAVE_MAPPING;
  const stored = readMappings(storage)['editor.save'];
  const value = stored ? parseSaveMapping(stored).canonical : DEFAULT_SAVE_MAPPING;
  applyMapping(value);
  return value;
}

export function saveSaveMapping(value, rows, storage = globalThis.localStorage) {
  if (!storage) throw Error('Browser settings storage is unavailable.');
  const normalized = validateSaveMapping(value, rows), settings = readMappings(storage);
  if (normalized === DEFAULT_SAVE_MAPPING) delete settings['editor.save'];
  else settings['editor.save'] = normalized;
  storage.setItem(SAVE_MAPPING_KEY, JSON.stringify(settings));
  applyMapping(normalized);
  return normalized;
}

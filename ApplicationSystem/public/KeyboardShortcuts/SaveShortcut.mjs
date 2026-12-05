// Nodevision/ApplicationSystem/public/KeyboardShortcuts/SaveShortcut.mjs
// Route the configured shared Save shortcut to the same callback as the toolbar.
import { getNodevisionCommandDefinition } from '../Commands/NodevisionCommandRegistry.mjs';

const pending = new WeakSet();

function activeOwner(target) {
  const cell = target?.activeCell, tabs = cell?.__nvPanelTabs;
  const tab = tabs?.tabs?.find(item => item.tabId === tabs.activeTabId);
  const host = tab?.contentElement?.querySelector?.('[data-nv-graphical-editor-root]');
  return host?.__nvHtmlEditorContext || host?.__nvMidiEditorContext || tab || cell?.__nvHtmlEditorContext || target?.__nvActiveHtmlEditorContext || cell || target;
}

// Ctrl/Cmd means either platform modifier, while all other modifiers match exactly.
export function matchesSaveShortcut(event, shortcut = getNodevisionCommandDefinition('editor.save')?.defaultShortcut) {
  if (!shortcut || event.isComposing) return false;
  const parts = String(shortcut).toLowerCase().split('+').map(part => part.trim()).filter(Boolean);
  const key = parts.pop();
  const either = parts.includes('ctrl/cmd') || parts.includes('cmd/ctrl');
  if (parts.some(part => !['ctrl/cmd', 'cmd/ctrl', 'ctrl', 'control', 'cmd', 'meta', 'shift', 'alt'].includes(part))) return false;
  if (either ? !(event.ctrlKey || event.metaKey) : Boolean(event.ctrlKey) !== (parts.includes('ctrl') || parts.includes('control')) || Boolean(event.metaKey) !== (parts.includes('cmd') || parts.includes('meta'))) return false;
  return Boolean(event.shiftKey) === parts.includes('shift') && Boolean(event.altKey) === parts.includes('alt') && String(event.key || '').toLowerCase() === key;
}

export function routeSaveShortcut(event, { target = globalThis.window, owner, activate } = {}) {
  if (event.defaultPrevented || !matchesSaveShortcut(event)) return false;
  event.preventDefault();
  event.stopPropagation?.();
  if (event.repeat) return true;
  if (activate?.() === false) return true;
  const active = owner || activeOwner(target);
  if (!active || (typeof active !== 'object' && typeof active !== 'function')) return true;
  if (pending.has(active) || active.isSaving) return true;
  if (typeof target.saveCurrentFile !== 'function') return true;
  pending.add(active);
  try {
    Promise.resolve(target.saveCurrentFile()).catch(error => console.error('Save shortcut failed:', error)).finally(() => pending.delete(active));
  } catch (error) { pending.delete(active); console.error('Save shortcut failed:', error); }
  return true;
}

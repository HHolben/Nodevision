// Nodevision/ApplicationSystem/public/Commands/CommandShortcuts.mjs
// Matches editor-local keyboard events against default shortcuts in the existing shared command registry.
import { getActivePanelElement } from '../panels/panelZoomPanParts/ownership.mjs';
import { getNodevisionCommandDefinition } from './NodevisionCommandRegistry.mjs';
export function matchesCommandShortcut(event, commandId) {
  const shortcut=getNodevisionCommandDefinition(commandId)?.defaultShortcut;
  if(!shortcut || event.defaultPrevented || isShortcutTextTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || event.repeat || event.isComposing) return false;
  return String(event.key || '').toLowerCase()===String(shortcut).toLowerCase();
}
export function isShortcutTextTarget(target) {
  return Boolean(target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="textbox"],.monaco-editor'));
}

export function hasBlockingModal(doc = globalThis.document) {
  return Array.from(doc?.querySelectorAll?.('dialog[open], [role=dialog][aria-modal=true]') || []).some(node => node.getClientRects().length > 0);
}

export function editorOwnsActivePanel(host, panel = getActivePanelElement(), focused = globalThis.document?.activeElement) {
  return Boolean(host?.isConnected && (panel ? panel === host || panel.contains(host) : host === focused || host.contains(focused)));
}

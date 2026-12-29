// Nodevision/ApplicationSystem/public/panels/toolbarCommands.mjs
// This module routes toolbar actions to contextual handlers, the active panel, or the existing callback loader. It checks session permissions before loading and invoking shared toolbar commands.
import { sessionActionAvailable } from '../Sessions/SessionActionAvailability.mjs';
import { loadCallback } from '/callbackLoader.mjs';

// Give the active editing context the first opportunity to handle an action.
function resolveToolbarContextHandler(item) {
  let contextName = String(item?.routeToContext || "").trim();
  const conditions = item?.conditions || {};
  if (!contextName && (
    Object.prototype.hasOwnProperty.call(conditions, "glbCanInsertBone") ||
    Object.prototype.hasOwnProperty.call(conditions, "glbCanInsertPrimitive") ||
    Object.prototype.hasOwnProperty.call(conditions, "glbCanEditMesh")
  )) {
    contextName = "GLBEditorContext";
  }
  if (!contextName) return null;
  const context = window[contextName];
  if (!context) return null;
  if (typeof context.handleToolbarAction === "function") return context.handleToolbarAction.bind(context);
  if (typeof context.handleAction === "function") return context.handleAction.bind(context);
  return null;
}

export function runToolbarItemCallback(item) {
  if (!item?.callbackKey) return;
  if (/^(?:insertBold|insertItalics|insertUnderline|insertStrikethrough|insertImage)$/.test(item.callbackKey) && window.NodevisionState?.currentMode==='IoTFirmwareEditing') {
    const owner=window.NodevisionIoTContext;
    if (owner?.canInsert && owner.isActive?.()) { owner.handleToolbarAction(item.callbackKey,item); return; }
  }
  const contextHandler = resolveToolbarContextHandler(item);
  if (typeof contextHandler === "function") {
    const handled = contextHandler(item.callbackKey, item);
    if (handled !== false) return;
  }
  if (item.routeToActivePanel) {
    const handler = window.NodevisionState?.activeActionHandler;
    if (typeof handler === "function") {
      const handled = handler(item.callbackKey, item);
      if (handled !== false) return;
    }
  }
  if (item.ToolbarCategory) handleToolbarClick(item.ToolbarCategory, item.callbackKey);
}


// === Dynamic callback loader ===
async function handleToolbarClick(category, key) {
  if(!sessionActionAvailable("toolbar.command"))return;
  // Loading a shared callback is asynchronous. Do not let a menu click in one
  // Arduino document insert into another document activated in the meantime.
  const formOwner = category.toLowerCase() === 'insert' && (key.startsWith('insertForm') || /^(?:insertH[1-6]|insertParagraph|insertOrderedList|insertUnorderedList|insertTable|insertLink)$/.test(key)) && window.NodevisionState?.currentMode === 'IoTFirmwareEditing'
    ? window.NodevisionIoTContext : null;
  const callback = await loadCallback(category.toLowerCase(), key);
  if (formOwner && (window.NodevisionIoTContext !== formOwner || !formOwner.isActive?.())) return;
  if(sessionActionAvailable("toolbar.command"))callback();
}


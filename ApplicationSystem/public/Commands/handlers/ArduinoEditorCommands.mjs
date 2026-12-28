// Open Arduino editor views using actual workspace cells and the shared document owner.
import { normalizeToolbarFilePath, resolveToolbarActiveFilePath } from '/panels/toolbarFileContext.mjs';
import { ensureAdjacentPanelCell } from '/panels/workspaceParts/workspaceAdjacentPanel.mjs';
import { loadPanelIntoCell } from '/panels/workspace.mjs';
import { hasLegacyArduinoBlocks, recognizeArduinoWebpages } from '/PanelInstances/EditorPanels/GraphicalEditors/ArduinoWebResources.mjs';
import { readIoTPage } from '/PanelInstances/EditorPanels/GraphicalEditors/IoTPageSource.mjs';
import { fetchArrayBuffer } from '/PanelInstances/EditorPanels/GraphicalEditors/FamilyEditorCommon.mjs';
import { recognizeDynamicArduinoPages } from '/PanelInstances/EditorPanels/GraphicalEditors/ArduinoDynamicWebpage.mjs';

export async function openArduinoInspectorCommand(_args, { commandId }) {
  if (!window.NodevisionIoTContext?.layers) return {ok:false,reason:'Open an Arduino document first.'};
  const panelId=commandId==='arduino.openLayers'?'SVGLayersPanel':'SVGPropertiesPanel';
  const split=ensureAdjacentPanelCell({originCell:window.activeCell,panelId,panelClass:'InfoPanel',edge:'right',splitPercent:70,reuseExistingPanel:true,reuseAdjacentSibling:false});
  if (!split?.cell) return {ok:false,reason:'Select a workspace panel first.'};
  window.activeCell=split.cell;
  await loadPanelIntoCell(panelId,{panelClass:'InfoPanel'});
  return {ok:true};
}

export async function openArduinoEditorCommand(_args, { commandId }) {
  const view = commandId === 'arduino.openLogic' ? 'logic' : commandId === 'arduino.openWeb' ? 'web' : 'source';
  const path = resolveToolbarActiveFilePath();
  if (!/(?:\.ino|\.nodevision\.iot\.cpp)$/i.test(path)) return { ok:false, reason:'Select an Arduino firmware document.' };
  if (window.__nvCodeEditorDirty && normalizeToolbarFilePath(window.__nvCodeEditorActivePath) === path) {
    return { ok:false, reason:'Save the source editor before opening an Arduino graphical view.' };
  }
  const hosts = [...document.querySelectorAll('[data-nv-graphical-editor-root]')];
  const owned = hosts.find(host => normalizeToolbarFilePath(host.dataset.nvGraphicalEditorPath) === path && host.__nvFamilyTextContext);
  const existing = hosts.find(host => normalizeToolbarFilePath(host.dataset.nvGraphicalEditorPath) === path && host.dataset.nvArduinoView === view);
  if (existing) {
    const cell = existing.closest('.panel-cell'), tab = cell?.__nvPanelTabs?.tabs?.find(item => item.contentElement?.contains(existing));
    if (cell && tab) { const { activatePanelTab } = await import('/panels/panelTabs.mjs'); activatePanelTab(cell, tab.tabId); }
    window.__nvActivateGraphicalEditorHost?.(existing); return { ok:true, focused:true, path, view };
  }
  const text = owned?.__nvFamilyTextContext?.getContent() ?? new TextDecoder().decode(await fetchArrayBuffer(path));
  if (!owned && hasLegacyArduinoBlocks(text) && view !== 'logic') return { ok:false, reason:'The legacy Blockly editor does not yet share source ownership with these views.' };
  if (view === 'web') {
    if (!readIoTPage(text).present && !recognizeArduinoWebpages(text).resources.some(item => item.routes.length) && !recognizeDynamicArduinoPages(text).length) return { ok:false, reason:'No supported webpage is recognized in this sketch.' };
  }
  const origin = window.activeCell?.closest?.('.panel-cell') || window.activeCell;
  const split = ensureAdjacentPanelCell({ originCell:origin, panelId:'GraphicalEditor', panelClass:'EditorPanel', edge:view === 'logic' ? 'left' : 'right', splitPercent:50, reuseExistingPanel:false, reuseAdjacentSibling:false });
  if (!split?.cell) return { ok:false, reason:'Select a workspace panel first.' };
  window.activeCell = split.cell;
  await loadPanelIntoCell('GraphicalEditor', { panelClass:'EditorPanel', filePath:path, editorMode:`arduino-${view}`, displayName:view === 'logic' ? 'Logic Editor' : view === 'web' ? 'Graphical Editor' : 'Source Editor' });
  return { ok:true, path, view };
}

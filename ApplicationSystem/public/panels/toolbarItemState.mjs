// Nodevision/ApplicationSystem/public/panels/toolbarItemState.mjs
// This module derives toolbar item availability from the active file, panel, and editor attention state. It applies the resulting enabled and checked states to toolbar buttons without constructing toolbar menus.
import { getActiveAnalysisTools } from '../RasterAnalysis/AnalysisToolsContext.mjs';
import { getSnapshot as getEditorAttentionSnapshot } from '../EditorAttentionState.mjs';
import { evaluateToolbarItemState } from './toolbarConditions.mjs';
import { normalizeToolbarFilePath, resolveToolbarActiveFilePath, isToolbarActiveFileIno, isToolbarActiveFileHtml, isToolbarActiveFilePdf, isToolbarActiveFileCsv, canToolbarActiveFileConvertToEpub, isToolbarActiveFilePatternExportable } from './toolbarFileContext.mjs';

// Translate application context into the declarative conditions used by toolbar items.
export function getToolbarItemState(item, state = window.NodevisionState || {}) {
  // Resolve once per item evaluation; later updates and dynamic resolvers get fresh context.
  const activePatternPath = resolveToolbarActiveFilePath(state);
  const activeHtml = isToolbarActiveFileHtml(state, activePatternPath), activePdf = isToolbarActiveFilePdf(state, activePatternPath);
  const modelExportContext = window.NodevisionModelExportContext || {};
  const contextPatternPath = normalizeToolbarFilePath(modelExportContext.filePath || modelExportContext.path || "");
  const modelPatternContextMatchesActiveFile = Boolean(
    activePatternPath && (!contextPatternPath || contextPatternPath === activePatternPath)
  );
  const enhancedState = {
    ...state,
    activeFileIsIno: isToolbarActiveFileIno(state, activePatternPath),
    activeArduinoWebEditor: Boolean(window.NodevisionIoTContext?.canInsert && window.NodevisionIoTContext?.isActive?.()),
    activeArduinoLogicEditor: Boolean(window.NodevisionIoTContext?.canInsertLogic && window.NodevisionIoTContext?.isActive?.()),
    activeFileIsArduinoDocument: /(?:\.ino|\.nodevision\.iot\.cpp)$/i.test(activePatternPath),
    activeFileIsHtml: activeHtml,
    activeFileIsPdf: activePdf,
    activeFileIsCsv: isToolbarActiveFileCsv(state, activePatternPath),
    activeFileIsWav: activePatternPath.toLowerCase().endsWith('.wav'),
    activeFileIsGlb: activePatternPath.toLowerCase().endsWith('.glb'),
    activeAnalysisToolsAvailable: Boolean(getActiveAnalysisTools()),
    activeFileIsSvg: activePatternPath.toLowerCase().endsWith(".svg"),
    activeFileIsReadablePage: activeHtml || activePdf,
    worldMapNotCreature: !window.VRWorldContext?.currentWorldDefinition?.metadata?.creature,
    activeFileCanConvertToEpub: canToolbarActiveFileConvertToEpub(state, activePatternPath),
    modelCanExport2DPattern: Boolean(
      typeof modelExportContext.export2DPattern === "function"
        && modelPatternContextMatchesActiveFile
        && isToolbarActiveFilePatternExportable(activePatternPath)
    ),
    requiresFile: Boolean(state.selectedFile || state.activeEditorFilePath || activePatternPath),
  };
  // The embedded editor consumes exactly the existing HTML form menu entries.
  // Use the same metadata for future form entries and require the Arduino web view.
  const tableInsert = item.callbackKey === 'insertTable' && item.modes?.includes('HTMLediting');
  const imageEntry = item.callbackKey === 'insertImage' && item.heading === 'Insert Image';
  const linkEdit = item.callbackKey === 'editHyperlink';
  const formEntry = item.heading === 'Form Element' || item.parentHeading === 'Form Element';
  const textGroup = item.heading === 'Insert Text' || item.parentHeading === 'Insert Text';
  const htmlBlock = item.heading === 'Insert Text' || /^(?:insertH[1-6]|insertParagraph|insertOrderedList|insertUnorderedList|insertBold|insertItalics|insertUnderline|insertStrikethrough|insertLink)$/.test(item.callbackKey || '');
  if (state.currentMode === 'IoTFirmwareEditing' && textGroup && (!enhancedState.activeArduinoWebEditor || !htmlBlock)) {
    return { visible:false, enabled:false, disabledReason:'' };
  }
  if ((formEntry || tableInsert || imageEntry || linkEdit) && state.currentMode === 'IoTFirmwareEditing' && !enhancedState.activeArduinoWebEditor) {
    return { visible:false, enabled:false, disabledReason:'' };
  }
  const effectiveItem = (formEntry || tableInsert || imageEntry || linkEdit) && state.currentMode === 'IoTFirmwareEditing'
    ? { ...item, modes:[...(item.modes || []), 'IoTFirmwareEditing'], ...(linkEdit ? {conditions:{activeArduinoWebEditor:true}} : {}) } : item;
  const itemState = evaluateToolbarItemState(effectiveItem, {
    state: enhancedState,
    attentionSnapshot: getEditorAttentionSnapshot(),
    conditionResolvers: window.NodevisionToolbarConditions || {},
  });
  if (itemState.visible && item.alwaysDisabled === true) { itemState.enabled = false; itemState.disabledReason = item.disabledReason || 'Unavailable.'; }
  if (item.checkedStateKey) {
    itemState.checked = Boolean(enhancedState[item.checkedStateKey]);
  }
  return itemState;
}

export function checkToolbarConditions(item, state = window.NodevisionState || {}) {
  return getToolbarItemState(item, state).visible;
}

export function applyToolbarButtonState(button, itemState) {
  if (!button || !itemState) return;
  const disabled = itemState.enabled === false;
  button.disabled = disabled;
  button.setAttribute("aria-disabled", String(disabled));
  button.classList.toggle("nv-toolbar-button-disabled", disabled);
  if (Object.prototype.hasOwnProperty.call(itemState, "checked")) {
    button.setAttribute("aria-pressed", itemState.checked ? "true" : "false");
    button.classList.toggle("nv-toolbar-button-active", Boolean(itemState.checked));
  } else {
    button.removeAttribute("aria-pressed");
    button.classList.remove("nv-toolbar-button-active");
  }
  if (disabled && itemState.disabledReason) {
    const baseTitle = button.dataset.tooltipText || button.title || "";
    const nextTitle = baseTitle.includes(itemState.disabledReason)
      ? baseTitle
      : `${baseTitle}${baseTitle ? "\n" : ""}${itemState.disabledReason}`;
    button.title = nextTitle;
    button.setAttribute("aria-description", itemState.disabledReason);
  } else {
    button.removeAttribute("aria-description");
  }
}

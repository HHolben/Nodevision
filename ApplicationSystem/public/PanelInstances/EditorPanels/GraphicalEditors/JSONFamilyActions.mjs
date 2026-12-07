// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/JSONFamilyActions.mjs
// Handle JSON editor mutations and publish its toolbar state.
import { showToolbarSubToolbar, updateToolbarState } from "/panels/createToolbar.mjs";
import { getSelectedRecord, selectedContainer, getAtPath, parseJsonText, syncSourceText, nextAvailableKey, valueType, pathKey, jsonPath, setStatus } from "./JSONFamilyUtils.mjs";
const JSON_MODE = "JSONEditing", TOOLBAR_HEADING = "JSON Tools";

export function handleToolbarAction(state, actionKey) {
  if (!state.session?.isActive()) return false;
  switch (actionKey) {
    case "jsonAddProperty":
      addProperty(state);
      break;
    case "jsonAddItem":
      addArrayItem(state);
      break;
    case "jsonDeleteNode":
      deleteSelectedNode(state);
      break;
    case "jsonRenameKey":
      state.refs.keyInput?.focus();
      state.refs.keyInput?.select?.();
      break;
    case "jsonFormat":
      formatDocument(state);
      break;
    case "jsonToggleSource":
      toggleSource(state);
      break;
    case "jsonApplySource":
      applySourceText(state);
      break;
    case "jsonSave":
      state.ops.saveJson(state).catch((err) => setStatus(state, `Save failed: ${err.message}`, "error"));
      break;
    case "jsonFitTree":
      state.cy?.fit(undefined, 42);
      break;
    default:
      console.warn("Unknown JSON editor toolbar action:", actionKey);
  }
}

function addProperty(state) {
  if (!applySourceBeforeMutation(state)) return;
  const target = selectedContainer(state, "object");
  if (!target) {
    setStatus(state, "Select an object to add a property.", "error");
    return;
  }
  const key = nextAvailableKey(target.value, "newProperty");
  target.value[key] = "";
  const newPath = target.path.concat(key);
  markDirty(state, `Added ${jsonPath(newPath)}`);
  state.ops.renderTree(state, pathKey(newPath));
}

function addArrayItem(state) {
  if (!applySourceBeforeMutation(state)) return;
  const target = selectedContainer(state, "array");
  if (!target) {
    setStatus(state, "Select an array to add an item.", "error");
    return;
  }
  target.value.push(null);
  const newPath = target.path.concat(target.value.length - 1);
  markDirty(state, `Added ${jsonPath(newPath)}`);
  state.ops.renderTree(state, pathKey(newPath));
}

function deleteSelectedNode(state) {
  if (!applySourceBeforeMutation(state)) return;
  const record = getSelectedRecord(state);
  if (!record || record.isRoot) {
    setStatus(state, "The root file node cannot be deleted.", "error");
    return;
  }
  const parent = getAtPath(state.data, record.parentPath || []);
  const key = record.path[record.path.length - 1];
  if (Array.isArray(parent)) parent.splice(Number(key), 1);
  else if (parent && typeof parent === "object") delete parent[key];
  markDirty(state, `Deleted ${record.jsonPath}`);
  state.ops.renderTree(state, pathKey(record.parentPath || []));
}

function formatDocument(state) {
  if (!applySourceBeforeMutation(state)) return;
  syncSourceText(state);
  setStatus(state, "JSON formatted", "ok");
}

function toggleSource(state) {
  state.sourceVisible = !state.sourceVisible;
  state.refs.sourcePanel.hidden = !state.sourceVisible;
  if (state.sourceVisible && !state.sourceDirty) syncSourceText(state);
  notifyToolbar(state);
}

function applySourceText(state) {
  try {
    state.data = parseJsonText(state.refs.source.value);
    state.sourceDirty = false;
    markDirty(state, "Applied source JSON", { syncSource: false });
    state.ops.renderTree(state, pathKey([]));
  } catch (err) {
    setStatus(state, `Source JSON is invalid: ${err.message}`, "error");
    notifyToolbar(state);
  }
}

export function applySourceBeforeMutation(state) {
  if (!state.sourceDirty) return true;
  try {
    state.data = parseJsonText(state.refs.source.value);
    state.sourceDirty = false;
    return true;
  } catch (err) {
    setStatus(state, `Source JSON is invalid: ${err.message}`, "error");
    notifyToolbar(state);
    return false;
  }
}

export function markDirty(state, message, options = {}) {
  state.dirty = true;
  if (options.syncSource !== false) syncSourceText(state);
  state.saveBuffer.dispatchEvent(new Event('input'));
  setStatus(state, message || "JSON changed", "ok");
  notifyToolbar(state, { fileIsDirty: true });
}

export function notifyToolbar(state, extra = {}) {
  if (!state.session?.isActive()) return;
  const record = getSelectedRecord(state);
  const selectedType = record?.type || valueType(state.data);
  updateToolbarState({
    currentMode: JSON_MODE,
    activePanelType: "GraphicalEditor",
    selectedFile: state.filePath,
    activeEditorFilePath: state.filePath,
    activeActionHandler: state.actionHandler,
    fileIsDirty: state.dirty,
    jsonSelectedType: selectedType,
    jsonCanDeleteSelection: Boolean(record && !record.isRoot),
    jsonCanRenameSelection: Boolean(record && !record.isRoot && !Array.isArray(getAtPath(state.data, record.parentPath || []))),
    jsonSourceVisible: state.sourceVisible,
    jsonSourceDirty: state.sourceDirty,
    ...extra,
  });
  showToolbarSubToolbar(TOOLBAR_HEADING, { force: true, toggle: false });
}


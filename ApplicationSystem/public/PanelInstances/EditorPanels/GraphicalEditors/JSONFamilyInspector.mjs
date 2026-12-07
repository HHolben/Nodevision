// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/JSONFamilyInspector.mjs
// Render and edit the selected JSON graph node.
import { pathKey, basename, getAtPath, getSelectedRecord, valueSummary, parsePrimitiveValue, setAtPath, defaultValueForType, setStatus } from "./JSONFamilyUtils.mjs";

export function selectPath(state, nextPathKey, options = {}) {
  const record = state.tree?.records.get(nextPathKey) || state.tree?.records.get(pathKey([]));
  if (!record) return;
  state.selectedPathKey = record.pathKey;
  if (state.cy) {
    state.cy.nodes().unselect();
    const id = state.tree.pathKeyToId.get(record.pathKey);
    const node = id ? state.cy.getElementById(id) : null;
    if (node?.length) node.select();
  }
  renderInspector(state, record);
  if (!options.skipToolbarRefresh) state.ops.notifyToolbar(state);
}

function renderInspector(state, record) {
  state.refs.pathInput.value = record.jsonPath;
  state.refs.keyInput.value = record.isRoot ? basename(state.filePath) : String(record.path[record.path.length - 1]);
  state.refs.keyInput.disabled = record.isRoot || Array.isArray(getAtPath(state.data, record.parentPath || []));
  state.refs.typeSelect.value = record.type;
  state.refs.help.textContent = inspectorHelpText(state, record);
  renderValueEditor(state, record);
}

function renderValueEditor(state, record) {
  const host = state.refs.valueEditor;
  host.innerHTML = "";
  const label = document.createElement("label");
  label.className = "nv-json-editor-field nv-json-editor-value-field";
  const caption = document.createElement("span");
  caption.textContent = "Value";
  label.appendChild(caption);

  if (record.type === "string") {
    const textarea = document.createElement("textarea");
    textarea.value = typeof record.value === "string" ? record.value : "";
    textarea.addEventListener("change", () => setSelectedPrimitiveValue(state, textarea.value));
    label.appendChild(textarea);
    host.appendChild(label);
    return;
  }

  if (record.type === "number") {
    const input = document.createElement("input");
    input.type = "number";
    input.value = Number.isFinite(record.value) ? String(record.value) : "0";
    input.addEventListener("change", () => setSelectedPrimitiveValue(state, input.value));
    label.appendChild(input);
    host.appendChild(label);
    return;
  }

  if (record.type === "boolean") {
    const select = document.createElement("select");
    select.innerHTML = `<option value="true">true</option><option value="false">false</option>`;
    select.value = record.value ? "true" : "false";
    select.addEventListener("change", () => setSelectedPrimitiveValue(state, select.value));
    label.appendChild(select);
    host.appendChild(label);
    return;
  }

  const summary = document.createElement("p");
  summary.className = "nv-json-editor-summary";
  summary.textContent = record.type === "null" ? "null" : valueSummary(record.value);
  host.appendChild(summary);
}

function inspectorHelpText(state, record) {
  if (record.isRoot) return "The root node is the file itself. Change its type to replace the whole document.";
  const parent = getAtPath(state.data, record.parentPath || []);
  if (Array.isArray(parent)) return "Array item keys are positional. Add or delete items from JSON Tools.";
  return "Object property keys are editable. Press Enter or leave the key field to rename.";
}

export function renameSelectedKey(state, rawKey) {
  if (!state.session?.isActive()) return;
  if (!state.ops.applySourceBeforeMutation(state)) return;
  const record = getSelectedRecord(state);
  if (!record || record.isRoot) return;
  const parent = getAtPath(state.data, record.parentPath || []);
  if (!parent || Array.isArray(parent) || typeof parent !== "object") return;

  const oldKey = String(record.path[record.path.length - 1]);
  const newKey = String(rawKey || "").trim();
  if (!newKey) {
    setStatus(state, "Object keys cannot be empty.", "error");
    renderInspector(state, record);
    return;
  }
  if (newKey !== oldKey && Object.prototype.hasOwnProperty.call(parent, newKey)) {
    setStatus(state, `A property named "${newKey}" already exists.`, "error");
    renderInspector(state, record);
    return;
  }
  if (newKey === oldKey) return;

  const entries = Object.entries(parent);
  Object.keys(parent).forEach((key) => delete parent[key]);
  entries.forEach(([key, value]) => { parent[key === oldKey ? newKey : key] = value; });
  const newPath = record.parentPath.concat(newKey);
  state.ops.markDirty(state, `Renamed ${oldKey} to ${newKey}`);
  state.ops.renderTree(state, pathKey(newPath));
}

export function changeSelectedType(state, nextType) {
  if (!state.session?.isActive()) return;
  if (!state.ops.applySourceBeforeMutation(state)) return;
  const record = getSelectedRecord(state);
  if (!record || record.type === nextType) return;
  setAtPath(state, record.path, defaultValueForType(nextType, record.value));
  state.ops.markDirty(state, `Changed ${record.jsonPath} to ${nextType}`);
  state.ops.renderTree(state, record.pathKey);
}

export function setSelectedPrimitiveValue(state, rawValue) {
  if (!state.session?.isActive()) return;
  if (!state.ops.applySourceBeforeMutation(state)) return;
  const record = getSelectedRecord(state);
  if (!record) return;
  try {
    const nextValue = parsePrimitiveValue(record.type, rawValue);
    setAtPath(state, record.path, nextValue);
    state.ops.markDirty(state, `Updated ${record.jsonPath}`);
    state.ops.renderTree(state, record.pathKey);
  } catch (err) {
    setStatus(state, err.message, "error");
    renderInspector(state, record);
  }
}


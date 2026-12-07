// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/JSONFamilyUtils.mjs
// Shared JSON editor value, path, formatting and status helpers.

export function getSelectedRecord(state) {
  return state.tree?.records.get(state.selectedPathKey) || null;
}

export function selectedContainer(state, expectedType) {
  const selected = getSelectedRecord(state);
  if (selected && selected.type === expectedType) return selected;
  if (selected?.parentPath) {
    const parentValue = getAtPath(state.data, selected.parentPath);
    if (valueType(parentValue) === expectedType) return { path: selected.parentPath, value: parentValue };
  }
  return null;
}

export function getAtPath(root, path = []) {
  let current = root;
  for (const part of path || []) {
    if (current == null) return undefined;
    current = current[part];
  }
  return current;
}

export function setAtPath(state, path, value) {
  if (!path.length) {
    state.data = value;
    return;
  }
  const parent = getAtPath(state.data, path.slice(0, -1));
  parent[path[path.length - 1]] = value;
}

export function parseJsonText(text) {
  const trimmed = String(text || "").trim();
  return JSON.parse(trimmed);
}

export function serializeJson(value) {
  return `${JSON.stringify(value, null, 2)}\n`;
}

export function syncSourceText(state) {
  if (!state.refs.source) return;
  state.refs.source.value = serializeJson(state.data);
  state.sourceDirty = false;
}

export function parsePrimitiveValue(type, rawValue) {
  if (type === "string") return String(rawValue ?? "");
  if (type === "number") {
    const value = Number(rawValue);
    if (!Number.isFinite(value)) throw new Error("Number values must be finite.");
    return value;
  }
  if (type === "boolean") return String(rawValue) === "true";
  if (type === "null") return null;
  return rawValue;
}

export function defaultValueForType(type, oldValue) {
  switch (type) {
    case "object": return {};
    case "array": return [];
    case "string": return typeof oldValue === "string" ? oldValue : "";
    case "number": return typeof oldValue === "number" && Number.isFinite(oldValue) ? oldValue : 0;
    case "boolean": return typeof oldValue === "boolean" ? oldValue : false;
    case "null": return null;
    default: return null;
  }
}

export function nextAvailableKey(objectValue, baseName) {
  if (!Object.prototype.hasOwnProperty.call(objectValue, baseName)) return baseName;
  let index = 2;
  while (Object.prototype.hasOwnProperty.call(objectValue, `${baseName}${index}`)) index += 1;
  return `${baseName}${index}`;
}

export function valueType(value) {
  if (Array.isArray(value)) return "array";
  if (value === null) return "null";
  return typeof value === "object" ? "object" : typeof value;
}

export function isContainer(value) {
  return value !== null && typeof value === "object";
}

export function valueSummary(value) {
  if (Array.isArray(value)) return `${value.length} item${value.length === 1 ? "" : "s"}`;
  if (value && typeof value === "object") {
    const count = Object.keys(value).length;
    return `${count} propert${count === 1 ? "y" : "ies"}`;
  }
  return primitivePreview(value);
}

export function primitivePreview(value) {
  if (typeof value === "string") return JSON.stringify(truncate(value, 60));
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value === null) return "null";
  return truncate(String(value), 60);
}

export function displayKey(key) {
  return typeof key === "number" ? `[${key}]` : String(key);
}

export function pathKey(path = []) {
  return JSON.stringify(path || []);
}

export function encodePathKey(key) {
  return encodeURIComponent(key).replace(/%/g, "_");
}

export function jsonPath(path = []) {
  let output = "$";
  for (const part of path || []) {
    if (typeof part === "number") output += `[${part}]`;
    else if (/^[A-Za-z_$][\w$]*$/.test(part)) output += `.${part}`;
    else output += `[${JSON.stringify(part)}]`;
  }
  return output;
}

export function basename(path) {
  const clean = String(path || "").replace(/\\/g, "/");
  return clean.split("/").filter(Boolean).pop() || clean || "JSON file";
}

export function shortLabel(label) {
  return truncate(String(label), 82);
}

export function truncate(value, limit) {
  const text = String(value);
  if (text.length <= limit) return text;
  return `${text.slice(0, Math.max(0, limit - 3))}...`;
}

export function setStatus(state, message, tone = "normal") {
  if (!state.status) return;
  state.status.textContent = message;
  state.status.dataset.tone = tone;
}


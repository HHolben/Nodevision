// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/JSONFamilyGraph.mjs
// Build bounded graph records from a JSON document.
import { pathKey, encodePathKey, valueType, isContainer, displayKey, primitivePreview, shortLabel, valueSummary, jsonPath } from "./JSONFamilyUtils.mjs";
const MAX_VISIBLE_NODES = 2500;

export function buildJsonTree(rootValue, rootLabel) {
  const treeState = {
    elements: [],
    records: new Map(),
    pathKeyToId: new Map(),
    nextNodeId: 1,
    visibleNodes: 0,
    truncated: false,
  };
  const rootRecord = createRecord([], null, rootLabel, rootValue, true);
  addRecordNode(treeState, rootRecord);
  if (isContainer(rootValue)) addChildRecords(treeState, rootRecord, rootValue);
  return {
    elements: treeState.elements,
    records: treeState.records,
    pathKeyToId: treeState.pathKeyToId,
    rootId: rootRecord.id,
    truncated: treeState.truncated,
  };
}

function addChildRecords(treeState, parentRecord, value) {
  if (treeState.visibleNodes >= MAX_VISIBLE_NODES) {
    addTruncatedNode(treeState, parentRecord);
    return;
  }
  if (Array.isArray(value)) {
    if (!value.length) {
      addPlaceholderNode(treeState, parentRecord, "(empty array)");
      return;
    }
    value.forEach((childValue, index) => addValueRecord(treeState, parentRecord, index, childValue));
    return;
  }
  const entries = Object.entries(value || {});
  if (!entries.length) {
    addPlaceholderNode(treeState, parentRecord, "(empty object)");
    return;
  }
  entries.forEach(([key, childValue]) => addValueRecord(treeState, parentRecord, key, childValue));
}

function addValueRecord(treeState, parentRecord, key, value) {
  if (treeState.visibleNodes >= MAX_VISIBLE_NODES) {
    addTruncatedNode(treeState, parentRecord);
    return;
  }
  const record = createRecord(parentRecord.path.concat(key), parentRecord.path, String(key), value, false);
  addRecordNode(treeState, record, parentRecord.id);
  if (isContainer(value)) addChildRecords(treeState, record, value);
}

function createRecord(path, parentPath, keyLabel, value, isRoot) {
  const key = pathKey(path);
  const id = path.length === 0 ? "json-root" : `json-node-${encodePathKey(key)}`;
  const type = valueType(value);
  const label = isRoot
    ? keyLabel
    : isContainer(value)
      ? displayKey(path[path.length - 1])
      : `${displayKey(path[path.length - 1])}: ${primitivePreview(value)}`;

  return {
    id,
    path,
    pathKey: key,
    parentPath,
    parentPathKey: parentPath ? pathKey(parentPath) : "",
    keyLabel,
    label,
    type,
    value,
    isRoot,
    jsonPath: jsonPath(path),
  };
}

function addRecordNode(treeState, record, parentId = null) {
  const classes = ["json-node", `json-${record.type}`];
  if (record.isRoot) classes.push("json-root");
  treeState.elements.push({
    group: "nodes",
    classes: classes.join(" "),
    data: {
      id: record.id,
      label: shortLabel(record.label),
      pathKey: record.pathKey,
      jsonPath: record.jsonPath,
      type: record.type,
      summary: valueSummary(record.value),
    },
  });
  treeState.records.set(record.pathKey, record);
  treeState.pathKeyToId.set(record.pathKey, record.id);
  treeState.visibleNodes += 1;
  if (parentId) {
    treeState.elements.push({
      group: "edges",
      data: { id: `edge-${parentId}-${record.id}`, source: parentId, target: record.id },
    });
  }
}

function addPlaceholderNode(treeState, parentRecord, label) {
  const id = `json-placeholder-${treeState.nextNodeId++}`;
  treeState.elements.push({
    group: "nodes",
    classes: "json-node json-empty",
    data: { id, label, placeholderForPathKey: parentRecord.pathKey, jsonPath: parentRecord.jsonPath, type: "empty", summary: label },
  });
  treeState.elements.push({ group: "edges", data: { id: `edge-${parentRecord.id}-${id}`, source: parentRecord.id, target: id } });
  treeState.visibleNodes += 1;
}

function addTruncatedNode(treeState, parentRecord) {
  if (treeState.truncated) return;
  treeState.truncated = true;
  const id = `json-truncated-${treeState.nextNodeId++}`;
  treeState.elements.push({
    group: "nodes",
    classes: "json-node json-truncated",
    data: {
      id,
      label: "more...",
      placeholderForPathKey: parentRecord.pathKey,
      jsonPath: parentRecord.jsonPath,
      type: "truncated",
      summary: `Document truncated after ${MAX_VISIBLE_NODES} nodes`,
    },
  });
  treeState.elements.push({ group: "edges", data: { id: `edge-${parentRecord.id}-${id}`, source: parentRecord.id, target: id } });
}


// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/JSONFamilyEditor.mjs
// Graphical JSON editor built on Cytoscape and the shared Nodevision toolbar system.
import {
  resetEditorHooks,
  ensureNodevisionState,
  createBaseLayout,
  fetchArrayBuffer,
} from "./FamilyEditorCommon.mjs";
import { updateToolbarState } from "/panels/createToolbar.mjs";
import { createFamilyTextSession } from './FamilyTextSession.mjs';

import { selectPath, renameSelectedKey, changeSelectedType, setSelectedPrimitiveValue } from "./JSONFamilyInspector.mjs";
import { installMetadataTools } from "./JSONFamilyMetadata.mjs";
import { createEditorState, buildEditorDom, renderLoadError } from "./JSONFamilyShell.mjs";
import { handleToolbarAction, applySourceBeforeMutation, markDirty, notifyToolbar } from "./JSONFamilyActions.mjs";
import { buildJsonTree } from "./JSONFamilyGraph.mjs";
import { treeLayout, cytoscapeStyle, ensureStylesheet, ensureCytoscape } from "./JSONFamilyStyle.mjs";
import { getSelectedRecord, selectedContainer, getAtPath, setAtPath, parseJsonText, serializeJson, syncSourceText, parsePrimitiveValue, defaultValueForType, nextAvailableKey, valueType, isContainer, valueSummary, primitivePreview, displayKey, pathKey, encodePathKey, jsonPath, basename, shortLabel, truncate, setStatus } from "./JSONFamilyUtils.mjs";

const JSON_MODE = "JSONEditing";


export async function renderEditor(filePath, container) {
  resetEditorHooks();
  ensureNodevisionState(JSON_MODE);
  ensureStylesheet();

  const { status, body } = createBaseLayout(container, `JSON Editor - ${filePath}`);
  body.className = "nv-json-editor-body";
  body.style.cssText = "flex:1;min-height:0;overflow:hidden;";
  body.inert = true;

  const state = createEditorState({ filePath, container, status });
  state.ops = { notifyToolbar, applySourceBeforeMutation, markDirty, renderTree, installCleanup, saveJson };
  state.actionHandler = (actionKey) => handleToolbarAction(state, actionKey);

  try {
    const [bytes, cytoscape] = await Promise.all([fetchArrayBuffer(filePath), ensureCytoscape()]);
    state.cytoscape = cytoscape;
    const text = new TextDecoder().decode(bytes);
    state.data = parseJsonText(text);
    state.saveBuffer = document.createElement('textarea');
    state.saveBuffer.value = serializeJson(state.data);
    buildEditorDom(state, body);
    syncSourceText(state);
    renderTree(state);
    installCleanup(state);
    const session = await createFamilyTextSession({ filePath, host:container, textarea:state.saveBuffer, bytes, mode:JSON_MODE,
      getLiveContent:() => state.sourceDirty ? state.refs.source.value : serializeJson(state.data),
      prepareSave:() => { state.saveBuffer.value = serializeJson(state.sourceDirty ? parseJsonText(state.refs.source.value) : state.data); },
      onActivate:current => { state.session = current; installMetadataTools(state); selectPath(state, state.selectedPathKey, { skipToolbarRefresh:true }); notifyToolbar(state); },
      onSaved:({ content, clean }) => {
        state.dirty = !clean;
        if (clean && state.sourceDirty) { state.data = parseJsonText(content); state.sourceDirty = false; syncSourceText(state); renderTree(state); }
        if (clean) setStatus(state, 'JSON saved', 'ok');
        notifyToolbar(state);
      },
    });
    state.session = session; body.inert = false;
    status.textContent = session.formatError() || "JSON loaded";
    return session;
  } catch (err) {
    renderLoadError(state, body, err);
    status.textContent = "Load failed";
  }
}

function renderTree(state, preferredPathKey = state.selectedPathKey) {
  if (!state.refs.graph || typeof state.cytoscape !== "function") return;
  if (state.cy) state.cy.destroy();

  const tree = buildJsonTree(state.data, basename(state.filePath));
  state.tree = tree;
  if (!tree.records.has(preferredPathKey)) preferredPathKey = pathKey([]);
  state.selectedPathKey = preferredPathKey;

  state.cy = state.cytoscape({
    container: state.refs.graph,
    elements: tree.elements,
    boxSelectionEnabled: false,
    autoungrabify: false,
    wheelSensitivity: 0.18,
    style: cytoscapeStyle(),
    layout: treeLayout(tree.rootId),
  });

  state.cy.on("tap", "node", (event) => {
    const data = event.target.data();
    selectPath(state, data.placeholderForPathKey || data.pathKey);
  });

  const currentGraph = state.cy;
  requestAnimationFrame(() => {
    if (state.cy !== currentGraph || !state.session?.isActive()) return;
    currentGraph.fit(undefined, 42);
    selectPath(state, state.selectedPathKey, { skipToolbarRefresh: true });
    notifyToolbar(state);
  });
}

async function saveJson(state, path = state.filePath) {
  return state.session?.save(path) ?? false;
}

function installCleanup(state) {
  state.container.__nvActiveEditorCleanup = () => {
    state.session?.destroy();
    if (state.cy) {
      state.cy.destroy();
      state.cy = null;
    }
    if (window.NodevisionState?.activeActionHandler === state.actionHandler) {
      updateToolbarState({ activeActionHandler: null, fileIsDirty: false });
    }
    if (window.NodevisionMetadataTools?.owner === state) {
      window.NodevisionMetadataTools = undefined;
    }
  };
}

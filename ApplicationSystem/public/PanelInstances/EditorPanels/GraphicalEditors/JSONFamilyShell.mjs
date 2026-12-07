// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/JSONFamilyShell.mjs
// Build the JSON editor shell and attach instance-owned controls.
import { pathKey, setStatus } from "./JSONFamilyUtils.mjs";
import { renameSelectedKey, changeSelectedType } from "./JSONFamilyInspector.mjs";

export function createEditorState({ filePath, container, status }) {
  return {
    filePath,
    container,
    status,
    cytoscape: null,
    cy: null,
    data: {},
    dirty: false,
    sourceVisible: false,
    sourceDirty: false,
    selectedPathKey: pathKey([]),
    tree: null,
    actionHandler: null,
    refs: {},
  };
}

export function buildEditorDom(state, body) {
  body.innerHTML = `
    <section class="nv-json-editor" aria-label="JSON graphical editor">
      <div class="nv-json-editor-graph-wrap">
        <div class="nv-json-editor-graph" data-json-editor-graph></div>
      </div>
      <aside class="nv-json-editor-inspector" data-json-editor-inspector>
        <h3>Selection</h3>
        <label class="nv-json-editor-field"><span>Path</span><input type="text" data-json-path readonly></label>
        <label class="nv-json-editor-field"><span>Key</span><input type="text" data-json-key></label>
        <label class="nv-json-editor-field">
          <span>Type</span>
          <select data-json-type>
            <option value="object">object</option>
            <option value="array">array</option>
            <option value="string">string</option>
            <option value="number">number</option>
            <option value="boolean">boolean</option>
            <option value="null">null</option>
          </select>
        </label>
        <div data-json-value-editor></div>
        <p class="nv-json-editor-help" data-json-help></p>
        <section class="nv-json-source-panel" data-json-source-panel hidden>
          <label><span>Source JSON</span><textarea id="markdown-editor" spellcheck="false" data-json-source></textarea></label>
        </section>
      </aside>
    </section>
  `;

  state.refs.graph = body.querySelector("[data-json-editor-graph]");
  state.refs.pathInput = body.querySelector("[data-json-path]");
  state.refs.keyInput = body.querySelector("[data-json-key]");
  state.refs.typeSelect = body.querySelector("[data-json-type]");
  state.refs.valueEditor = body.querySelector("[data-json-value-editor]");
  state.refs.help = body.querySelector("[data-json-help]");
  state.refs.sourcePanel = body.querySelector("[data-json-source-panel]");
  state.refs.source = body.querySelector("[data-json-source]");

  state.refs.keyInput.addEventListener("change", () => renameSelectedKey(state, state.refs.keyInput.value));
  state.refs.keyInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      renameSelectedKey(state, state.refs.keyInput.value);
    }
  });
  state.refs.typeSelect.addEventListener("change", () => changeSelectedType(state, state.refs.typeSelect.value));
  state.refs.source.addEventListener("input", () => {
    state.sourceDirty = true;
    state.dirty = true;
    state.saveBuffer.dispatchEvent(new Event('input'));
    setStatus(state, "Source edits pending. Save or use JSON Tools > Apply Source.", "warn");
    state.ops.notifyToolbar(state);
  });
}

export function renderLoadError(state, body, err) {
  body.innerHTML = `<section class="nv-json-editor-error"><h3>JSON could not be loaded</h3><p></p></section>`;
  body.querySelector("p").textContent = err?.message || String(err);
  state.ops.installCleanup(state);
}


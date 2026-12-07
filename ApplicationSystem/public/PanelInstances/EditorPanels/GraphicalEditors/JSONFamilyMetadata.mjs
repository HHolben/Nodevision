// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/JSONFamilyMetadata.mjs
// Read and edit metadata through the owning JSON editor.
import { updateToolbarState } from "/panels/createToolbar.mjs";
import { syncSourceText, pathKey, setStatus } from "./JSONFamilyUtils.mjs";

function normalizeMetadataTags(value) {
  if (Array.isArray(value)) return value.map((item) => String(item || "").trim()).filter(Boolean);
  return String(value || "")
    .split(/[;,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function readJsonDocumentMetadata(state) {
  const root = state.data && typeof state.data === "object" && !Array.isArray(state.data) ? state.data : null;
  const metadata = root?.metadata && typeof root.metadata === "object" && !Array.isArray(root.metadata)
    ? root.metadata
    : {};
  return {
    formatLabel: "JSON document",
    fields: ["title", "description", "author", "tags"],
    title: String(metadata.title || "").trim(),
    description: String(metadata.description || "").trim(),
    author: String(metadata.author || "").trim(),
    tags: normalizeMetadataTags(metadata.tags),
  };
}

export function installMetadataTools(state) {
  window.NodevisionMetadataTools = {
    owner: state,
    formatLabel: "JSON document",
    fields: ["title", "description", "author", "tags"],
    readMetadata: () => readJsonDocumentMetadata(state),
    applyMetadata: (patch = {}) => {
      if (!state.session?.isActive()) throw Error('This JSON editor is not active.');
      if (state.sourceDirty && !state.ops.applySourceBeforeMutation(state)) {
        throw new Error("Source JSON is invalid");
      }
      if (!state.data || typeof state.data !== "object" || Array.isArray(state.data)) {
        throw new Error("Metadata requires a root JSON object");
      }
      const current = state.data.metadata && typeof state.data.metadata === "object" && !Array.isArray(state.data.metadata)
        ? state.data.metadata
        : {};
      state.data.metadata = {
        ...current,
        title: String(patch.title || "").trim(),
        description: String(patch.description || "").trim(),
        author: String(patch.author || "").trim(),
        tags: normalizeMetadataTags(patch.tags),
      };
      state.ops.markDirty(state, "Metadata updated");
      state.ops.renderTree(state, pathKey(["metadata"]));
      window.dispatchEvent(new CustomEvent("nv-show-subtoolbar", {
        detail: { heading: "Metadata", force: true, toggle: false },
      }));
      return readJsonDocumentMetadata(state);
    },
  };
}


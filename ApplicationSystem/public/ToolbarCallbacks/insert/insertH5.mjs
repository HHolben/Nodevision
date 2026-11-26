// Nodevision/ApplicationSystem/public/ToolbarCallbacks/insert/insertH5.mjs
// This file defines browser-side insert H5 logic for the Nodevision UI. It renders interface components and handles user interactions.
import { insertMarkdownHeadingIfActive } from "./utils/markdownInsertHelpers.mjs";
import { insertBlock, resolveHeadingEditor } from "./utils/insertHelpers.mjs";

export default function insertH5() {
  if (insertMarkdownHeadingIfActive(5)) return;

  const editorEl = resolveHeadingEditor();
  if (!editorEl) {
    console.warn("insertH5: No active supported editor found.");
    return;
  }

  insertBlock(editorEl, "h5");
}

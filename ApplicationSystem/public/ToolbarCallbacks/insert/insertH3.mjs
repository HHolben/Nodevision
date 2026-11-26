// Nodevision/ApplicationSystem/public/ToolbarCallbacks/insert/insertH3.mjs
// This file defines browser-side insert H3 logic for the Nodevision UI. It renders interface components and handles user interactions.
import { insertMarkdownHeadingIfActive } from "./utils/markdownInsertHelpers.mjs";
import { insertBlock, resolveHeadingEditor } from "./utils/insertHelpers.mjs";

export default function insertH3() {
  if (insertMarkdownHeadingIfActive(3)) return;

  const editorEl = resolveHeadingEditor();
  if (!editorEl) {
    console.warn("insertH3: No active supported editor found.");
    return;
  }

  insertBlock(editorEl, "h3");
}

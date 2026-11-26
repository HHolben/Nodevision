// Nodevision/ApplicationSystem/public/ToolbarCallbacks/insert/insertH2.mjs
// This file defines browser-side insert H2 logic for the Nodevision UI. It renders interface components and handles user interactions.
import { insertMarkdownHeadingIfActive } from "./utils/markdownInsertHelpers.mjs";
import { insertBlock, resolveHeadingEditor } from "./utils/insertHelpers.mjs";

export default function insertH2() {
  if (insertMarkdownHeadingIfActive(2)) return;

  const editorEl = resolveHeadingEditor();
  if (!editorEl) {
    console.warn("insertH2: No active supported editor found.");
    return;
  }

  insertBlock(editorEl, "h2");
}

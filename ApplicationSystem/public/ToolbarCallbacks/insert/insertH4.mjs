// Nodevision/ApplicationSystem/public/ToolbarCallbacks/insert/insertH4.mjs
// This file defines browser-side insert H4 logic for the Nodevision UI. It renders interface components and handles user interactions.
import { insertMarkdownHeadingIfActive } from "./utils/markdownInsertHelpers.mjs";
import { insertBlock, resolveHeadingEditor } from "./utils/insertHelpers.mjs";

export default function insertH4() {
  if (insertMarkdownHeadingIfActive(4)) return;

  const editorEl = resolveHeadingEditor();
  if (!editorEl) {
    console.warn("insertH4: No active supported editor found.");
    return;
  }

  insertBlock(editorEl, "h4");
}

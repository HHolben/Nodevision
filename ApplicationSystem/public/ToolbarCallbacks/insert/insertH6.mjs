// Nodevision/ApplicationSystem/public/ToolbarCallbacks/insert/insertH6.mjs
// This file defines browser-side insert H6 logic for the Nodevision UI. It renders interface components and handles user interactions.
import { insertMarkdownHeadingIfActive } from "./utils/markdownInsertHelpers.mjs";
import { insertBlock, resolveHeadingEditor } from "./utils/insertHelpers.mjs";

export default function insertH6() {
  if (insertMarkdownHeadingIfActive(6)) return;

  const editorEl = resolveHeadingEditor();
  if (!editorEl) {
    console.warn("insertH6: No active supported editor found.");
    return;
  }

  insertBlock(editorEl, "h6");
}

// Nodevision/ApplicationSystem/public/ToolbarCallbacks/insert/insertH1.mjs
// This file defines browser-side insert H1 logic for the Nodevision UI. It renders interface components and handles user interactions.
import { insertMarkdownHeadingIfActive } from "./utils/markdownInsertHelpers.mjs";
import { insertBlock, resolveHeadingEditor } from "./utils/insertHelpers.mjs";

export default function insertH1() {
  if (insertMarkdownHeadingIfActive(1)) return;

  const editorEl = resolveHeadingEditor();
  if (!editorEl) {
    console.warn("insertH1: No active supported editor found.");
    return;
  }

  insertBlock(editorEl, "h1");
}

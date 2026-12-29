// Nodevision/ApplicationSystem/public/ToolbarCallbacks/insert/insertUnorderedList.mjs
// This file defines browser-side insert Unordered List logic for the Nodevision UI. It renders interface components and handles user interactions.

import { createHtmlList, insertEmbeddedHtmlList } from "./utils/htmlListInsertion.mjs";

export default function insertUnorderedList() {
  if (insertEmbeddedHtmlList("ul")) return;
  const wysiwyg = document.querySelector("#wysiwyg[contenteditable='true']");

  if (!wysiwyg) {
    console.warn("insertUnorderedList: No active HTML WYSIWYG editor found.");
    return;
  }

  wysiwyg.focus();

  const sel = window.getSelection();
  if (!sel.rangeCount) {
    console.warn("insertUnorderedList: No selection range available.");
    return;
  }

  const range = sel.getRangeAt(0);
  const selectedText = range.toString().trim();

  // Create list structure
  const ul = createHtmlList(document, "ul", [selectedText || "List item"]);
  const li = ul.firstElementChild;

  // Replace selection with list
  range.deleteContents();
  range.insertNode(ul);

  // Move cursor inside <li>
  sel.removeAllRanges();
  const newRange = document.createRange();
  newRange.selectNodeContents(li);
  newRange.collapse(false);
  sel.addRange(newRange);
}

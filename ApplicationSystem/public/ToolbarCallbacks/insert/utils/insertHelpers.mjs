// Nodevision/ApplicationSystem/public/ToolbarCallbacks/insert/utils/insertHelpers.mjs
// This file defines browser-side insert Helpers logic for the Nodevision UI. It renders interface components and handles user interactions.
import { insertHtmlBlock } from "./htmlBlockInsertion.mjs";

// Utility functions for inserting text or elements into editors
// Supports both <textarea> and contentEditable editors

/**
 * Insert text or tags into a <textarea> or <input type="text">
 * @param {HTMLTextAreaElement|HTMLInputElement} el
 * @param {string} startTag
 * @param {string} endTag
 */
export function insertIntoTextarea(el, startTag, endTag) {
  const start = el.selectionStart;
  const end = el.selectionEnd;
  const value = el.value;

  el.value =
    value.slice(0, start) +
    startTag +
    value.slice(start, end) +
    endTag +
    value.slice(end);

  const newPos = end + startTag.length + endTag.length;
  el.setSelectionRange(newPos, newPos);
  el.focus();
}

/**
 * Insert a block element (like <h1>) or inline tags into contentEditable editor
 * @param {HTMLElement} el - the contentEditable element
 * @param {string} tagName - block-level element tagName (e.g., 'h1', 'h2', 'p')
 * @param {string} defaultText - text to insert if nothing is selected
 */
export function insertIntoContentEditable(el, tagName = "h1", defaultText = "Heading") {
  if (el?.__nvEmbeddedHtmlAdapter) return el.__nvEmbeddedHtmlAdapter.insertBlock(tagName, defaultText);
  if (el.__nvHtmlEditorContext) return insertHtmlBlock(el, tagName, defaultText);
  el.focus();
  const selection = window.getSelection();
  if (!selection.rangeCount) return;
  const range = selection.getRangeAt(0);
  const node = document.createElement(tagName);
  node.textContent = range.toString() || defaultText;
  range.deleteContents();
  range.insertNode(node);
  const after = document.createTextNode("\u00a0");
  node.after(after);
  selection.collapse(after, 1);
}

/**
 * Convenience function: insert <h1> or other block element depending on selection
 */
export function insertBlock(el, tagName = "h1") {
  if (!el) return;
  if (el.__nvEmbeddedHtmlAdapter) return insertIntoContentEditable(el, tagName);
  if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
    insertIntoTextarea(el, `<${tagName}>`, `</${tagName}>`);
  } else if (el.isContentEditable) {
    insertIntoContentEditable(el, tagName);
  } else {
    console.warn("insertBlock: Unsupported editor element", el);
  }
}

// Resolve retained HTML tabs by their owning context before considering legacy editors.
export function resolveHeadingEditor() {
  if (window.NodevisionState?.currentMode === 'IoTFirmwareEditing') {
    const owner=window.NodevisionIoTContext;
    return owner?.canInsert && owner.isActive?.() ? owner.getHtmlEditorRoot?.() : null;
  }
  const activeHtml = window.__nvActiveHtmlEditorContext?.editorElement;
  const cell = window.activeCell;
  const owner = cell || window.__nvActivePanelElement;
  const tabs = cell?.__nvPanelTabs;
  const activeTab = tabs?.tabs?.find(tab => tab.tabId === tabs.activeTabId);
  const htmlMode = ["HTMLediting", "EPUBediting"].includes(window.NodevisionState?.currentMode);
  if (htmlMode && activeHtml?.isConnected && owner?.contains(activeHtml)
    && (!tabs || activeTab?.contentElement?.contains(activeHtml))) return activeHtml;
  if (htmlMode) return null;
  const panel = window.activeCell?.querySelector?.('.editor-panel.active, .active-editor, [data-editor-active="true"], #editor-root')
    || document.querySelector('.editor-panel.active, .active-editor, [data-editor-active="true"], #editor-root');
  return panel?.querySelector('textarea, input[type="text"]')
    || panel?.querySelector('[contenteditable="true"]') || null;
}

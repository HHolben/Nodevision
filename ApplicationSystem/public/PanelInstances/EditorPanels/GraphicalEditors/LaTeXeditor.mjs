// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/LaTeXeditor.mjs
// This editor authors LaTeX equations with live preview. The toolbar inserts shared equation snippets into the active text area.

import {
  resetEditorHooks,
  ensureNodevisionState,
  createBaseLayout,
  fetchArrayBuffer,
  escapeHTML,
  countWords,
} from "./FamilyEditorCommon.mjs";
import { updateToolbarState } from "/panels/createToolbar.mjs";
import { setWordCount } from "/StatusBar.mjs";
import { applyEquationActionToInput } from "/Equation/EquationExpressionEditor.mjs";
import { createFamilyTextSession } from './FamilyTextSession.mjs';

const EQUATION_MODE = "EquationEditing";
let mathJaxReady = null;

function ensureMathJax() {
  if (window.MathJax?.typesetPromise) return Promise.resolve();
  if (mathJaxReady) return mathJaxReady;

  mathJaxReady = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-mml-chtml.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = reject;
    document.head.appendChild(script);
  });

  return mathJaxReady.catch(() => {});
}

function renderPreview(previewRef, latex = "") {
  if (!previewRef) return;
  previewRef.innerHTML = latex.trim()
    ? `\\(${escapeHTML(latex)}\\)`
    : "<span style=\"color:#666;\">Type LaTeX to preview</span>";

  if (window.MathJax?.typesetPromise) {
    window.MathJax.typesetPromise([previewRef]).catch(() => {});
  } else {
    ensureMathJax().then(() => window.MathJax?.typesetPromise?.([previewRef])).catch(() => {});
  }
}

export async function renderEditor(filePath, container) {
  resetEditorHooks();
  ensureNodevisionState(EQUATION_MODE);
  const { body, status } = createBaseLayout(container, `LaTeX Equation — ${filePath}`);

  const editorWrapper = document.createElement("div");
  editorWrapper.style.cssText = "display:flex;gap:12px;height:100%;";

  const textareaRef = document.createElement("textarea");
  textareaRef.id = "latex-equation-editor";
  textareaRef.style.cssText = [
    "flex:1",
    "min-height:260px",
    "resize:none",
    "padding:12px",
    "box-sizing:border-box",
    "font:14px/1.6 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace",
    "border:1px solid #c9c9c9",
    "border-radius:8px",
    "background:#fff",
    "color:#111",
  ].join(";");

  const previewRef = document.createElement("div");
  previewRef.id = "latex-preview";
  previewRef.style.cssText = [
    "flex:1",
    "min-height:260px",
    "padding:12px",
    "box-sizing:border-box",
    "border:1px solid #c9c9c9",
    "border-radius:8px",
    "background:#fafafa",
    "overflow:auto",
    "font:14px/1.6 'Times New Roman', serif",
  ].join(";");
  previewRef.setAttribute("aria-live", "polite");

  editorWrapper.appendChild(textareaRef);
  editorWrapper.appendChild(previewRef);
  body.appendChild(editorWrapper);

  const handleEquationToolbarAction = actionKey => {
    const handled = applyEquationActionToInput(textareaRef, actionKey, { dialect: "latex" });
    if (!handled) console.warn("Unhandled equation toolbar action:", actionKey);
  };
  textareaRef.addEventListener("input", () => {
    renderPreview(previewRef, textareaRef.value);
    setWordCount(countWords(textareaRef.value));
  });

  window.NodevisionState = window.NodevisionState || {};
  window.NodevisionState.activeActionHandler = handleEquationToolbarAction;

  updateToolbarState({
    currentMode: EQUATION_MODE,
    activeActionHandler: handleEquationToolbarAction,
    selectedFile: filePath,
    fileIsDirty: false,
  });

  let bytes;
  try {
    bytes = await fetchArrayBuffer(filePath);
    textareaRef.value = new TextDecoder().decode(bytes);
    status.textContent = `Loaded (${textareaRef.value.length.toLocaleString()} chars)`;
  } catch (error) {
    if (!String(error.message).startsWith('404 ')) throw error;
    bytes = null;
    textareaRef.value = "";
    status.textContent = "New equation file";
  }

  renderPreview(previewRef, textareaRef.value);
  setWordCount(countWords(textareaRef.value));
  const session = await createFamilyTextSession({ filePath, host:container, textarea:textareaRef, bytes, mode:EQUATION_MODE,
    onActivate:() => updateToolbarState({ activeActionHandler:handleEquationToolbarAction }) });
  if (session.formatError()) status.textContent = `${session.formatError()} Use an encoding-aware editor to edit this file.`;
  return session;
}

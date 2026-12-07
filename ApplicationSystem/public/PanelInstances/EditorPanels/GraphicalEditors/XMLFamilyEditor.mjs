// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/XMLFamilyEditor.mjs
// This file defines browser-side XMLFamily Editor logic for the Nodevision UI. It renders interface components and handles user interactions.
import {
  resetEditorHooks,
  ensureNodevisionState,
  createBaseLayout,
  fetchArrayBuffer,
  countWords,
} from "./FamilyEditorCommon.mjs";
import { setWordCount } from "/StatusBar.mjs";
import { createFamilyTextSession } from './FamilyTextSession.mjs';

function validateXML(text) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const parseError = doc.querySelector("parsererror");
  if (parseError) throw new Error(parseError.textContent || "XML parse error");
  return doc;
}

export async function renderEditor(filePath, container) {
  resetEditorHooks();
  ensureNodevisionState("XMLFamilyEditing");
  const { status, body } = createBaseLayout(container, `XML Editor — ${filePath}`);

  const toolbar = document.createElement("div");
  toolbar.style.cssText = "display:flex;gap:8px;align-items:center;";
  body.appendChild(toolbar);

  const validateBtn = document.createElement("button");
  validateBtn.textContent = "Validate XML";
  validateBtn.style.cssText = "padding:6px 10px;cursor:pointer;";
  toolbar.appendChild(validateBtn);

  const stateLabel = document.createElement("span");
  stateLabel.style.cssText = "font:12px monospace;color:#555;";
  stateLabel.textContent = "Waiting for input...";
  toolbar.appendChild(stateLabel);

  const textarea = document.createElement("textarea");
  textarea.id = "markdown-editor";
  textarea.spellcheck = false;
  textarea.style.cssText = [
    "width:100%",
    "height:calc(100% - 40px)",
    "min-height:240px",
    "resize:none",
    "padding:12px",
    "box-sizing:border-box",
    "font:13px/1.5 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    "border:1px solid #c9c9c9",
    "border-radius:8px",
    "background:#fff",
    "color:#111",
  ].join(";");
  body.appendChild(textarea);

  const runValidation = () => {
    try {
      validateXML(textarea.value || "<root/>");
      stateLabel.textContent = "Valid XML";
      stateLabel.style.color = "#166534";
      return true;
    } catch (err) {
      stateLabel.textContent = `Invalid XML: ${err.message}`;
      stateLabel.style.color = "#b00020";
      return false;
    }
  };

  validateBtn.addEventListener("click", runValidation);
  textarea.addEventListener("input", runValidation);

  const updateCount = () => setWordCount(countWords(textarea.value));
  textarea.addEventListener("input", updateCount);

  try {
    const bytes = await fetchArrayBuffer(filePath);
    const text = new TextDecoder().decode(bytes);
    textarea.value = text;
    runValidation();

    const session = await createFamilyTextSession({ filePath, host:container, textarea, bytes, mode:'XMLFamilyEditing', validate:content => validateXML(content || '<root/>') });

    status.textContent = session.formatError() ? `${session.formatError()} Use an encoding-aware editor to edit this file.` : "XML loaded";
    updateCount();
    return session;
  } catch (err) {
    body.innerHTML = `<div style="color:#b00020;font:13px monospace;">Failed to load XML: ${err.message}</div>`;
    status.textContent = "Load failed";
    setWordCount(0);
  }
}

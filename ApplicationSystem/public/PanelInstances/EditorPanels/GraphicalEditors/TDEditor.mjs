// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/TDEditor.mjs
// Graphical editor for W3C WoT Thing Description .td.json files.

import {
  buildGardenBed1Template,
  formatThingDescription,
  parseThingDescriptionText,
  validateThingDescription,
} from "/ThingDescription/ThingDescriptionModel.mjs";
import {
  resetEditorHooks,
  ensureNodevisionState,
  createBaseLayout,
  fetchArrayBuffer,
} from "./FamilyEditorCommon.mjs";
import { createFamilyTextSession } from './FamilyTextSession.mjs';
import { renderForm, ioRow, affordanceRow, loggerRow, addTableRow } from './TDFormView.mjs';
import { collectTd } from './TDFormModel.mjs';
import { confirmWorkspace } from '/ui/modals/WorkspaceDialog.mjs';

export async function renderEditor(filePath, container) {
  resetEditorHooks();
  ensureNodevisionState("ThingDescriptionEditing");
  const { status, body } = createBaseLayout(container, `Thing Description Editor - ${filePath}`);
  body.style.overflow = "hidden";

  const root = document.createElement("div");
  root.inert = true;
  root.style.cssText = "display:flex;flex-direction:column;height:100%;gap:10px;min-height:0;";
  body.appendChild(root);

  let bytes, currentTd, session;
  try { bytes = await fetchArrayBuffer(filePath); }
  catch (err) {
    if (String(err.message).startsWith('404 ')) bytes = null;
    else { status.textContent = `Load failed: ${err.message}`; return; }
  }
  try {
    const text = bytes === null ? '' : new TextDecoder().decode(bytes);
    currentTd = text.trim() ? parseThingDescriptionText(text) : buildGardenBed1Template();
  } catch (err) { status.textContent = `Load failed: ${err.message}`; return; }

  const toolbar = document.createElement("div");
  toolbar.style.cssText = "display:flex;gap:8px;align-items:center;flex-wrap:wrap;";
  toolbar.innerHTML = `
    <button data-action="template" type="button">Create Garden Sensor Template</button>
    <button data-action="view-json" type="button">View JSON</button>
    <button data-action="edit-json" type="button">Edit JSON</button>
    <span data-field="status" style="font:12px monospace;color:#52606d;"></span>
  `;
  root.appendChild(toolbar);

  const editorShell = document.createElement("div");
  editorShell.style.cssText = "display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:10px;flex:1;min-height:0;";
  root.appendChild(editorShell);

  const formPane = document.createElement("div");
  formPane.style.cssText = "overflow:auto;display:flex;flex-direction:column;gap:10px;padding-right:4px;";
  editorShell.appendChild(formPane);

  const sidePane = document.createElement("div");
  sidePane.style.cssText = "overflow:auto;border-left:1px solid #d8dde6;padding-left:10px;display:flex;flex-direction:column;gap:10px;";
  editorShell.appendChild(sidePane);

  const jsonPane = document.createElement("textarea");
  jsonPane.id = "markdown-editor";
  jsonPane.spellcheck = false;
  jsonPane.style.cssText = "display:none;width:100%;height:100%;min-height:360px;resize:none;font:12px/1.45 ui-monospace,Menlo,Consolas,monospace;border:1px solid #c9c9c9;border-radius:8px;padding:10px;box-sizing:border-box;";
  root.appendChild(jsonPane);
  const saveBuffer = document.createElement('textarea');
  let editVersion = 0;
  const markDirty = () => { editVersion++; saveBuffer.dispatchEvent(new Event('input')); };
  root.addEventListener('input', markDirty);
  root.addEventListener('change', markDirty);

  const render = () => renderForm({ formPane, sidePane, td: currentTd });
  render();

  const setStatus = (message, isError = false) => {
    status.textContent = message;
    const local = toolbar.querySelector('[data-field="status"]');
    if (local) {
      local.textContent = message;
      local.style.color = isError ? "#b00020" : "#166534";
    }
  };

  const showForm = () => {
    editorShell.style.display = "grid";
    jsonPane.style.display = "none";
  };
  const showJson = (editable) => {
    try {
      if (editorShell.style.display !== "none") currentTd = collectTd(formPane, sidePane, currentTd);
      else if (!jsonPane.readOnly) currentTd = parseThingDescriptionText(jsonPane.value);
      jsonPane.value = formatThingDescription(currentTd);
      jsonPane.readOnly = !editable;
      jsonPane.style.background = editable ? "#fff" : "#f7f8fa";
      editorShell.style.display = "none";
      jsonPane.style.display = "block";
      setStatus(editable ? "Editing raw JSON" : "Viewing raw JSON");
    } catch (err) {
      setStatus(err.message, true);
    }
  };

  toolbar.querySelector('[data-action="template"]')?.addEventListener("click", async () => {
    const version = editVersion, owner = session;
    if (owner?.isDirty() && !await confirmWorkspace('Replace your unsaved Thing Description edits with the template?', { title: 'Replace edits', confirmText: 'Replace' })) return;
    if (!owner?.isActive() || version !== editVersion) return;
    currentTd = buildGardenBed1Template();
    showForm();
    render();
    markDirty();
    setStatus("Garden Bed 1 template loaded");
  });
  toolbar.querySelector('[data-action="view-json"]')?.addEventListener("click", () => showJson(false));
  toolbar.querySelector('[data-action="edit-json"]')?.addEventListener("click", () => showJson(true));

  root.addEventListener("click", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const action = target.dataset.action;
    if (action === "back-form") {
      try {
        if (jsonPane.style.display !== "none" && !jsonPane.readOnly) currentTd = parseThingDescriptionText(jsonPane.value);
        showForm();
        render();
        setStatus("Graphical editor updated from JSON");
      } catch (err) {
        setStatus(err.message, true);
      }
      return;
    }
    if (action === "add-io") addTableRow(formPane.querySelector('[data-table="io"] tbody'), ioRow({}));
    if (action === "add-property") addTableRow(formPane.querySelector('[data-table="properties"] tbody'), affordanceRow("property", "", {}));
    if (action === "add-action") addTableRow(formPane.querySelector('[data-table="actions"] tbody'), affordanceRow("action", "", {}));
    if (action === "add-event") addTableRow(formPane.querySelector('[data-table="events"] tbody'), affordanceRow("event", "", {}));
    if (action === "add-logger") addTableRow(formPane.querySelector('[data-table="loggers"] tbody'), loggerRow({}));
    if (action === "remove-row") target.closest("tr")?.remove();
    if (['add-io', 'add-property', 'add-action', 'add-event', 'add-logger', 'remove-row'].includes(action)) markDirty();
    if (action === "validate") {
      try {
        const next = jsonPane.style.display !== "none" && !jsonPane.readOnly ? parseThingDescriptionText(jsonPane.value) : collectTd(formPane, sidePane, currentTd);
        validateThingDescription(next);
        setStatus("Thing Description is valid");
      } catch (err) {
        setStatus(err.message, true);
      }
    }
  });

  const getText = () => {
    if (jsonPane.style.display !== "none" && !jsonPane.readOnly) {
      currentTd = parseThingDescriptionText(jsonPane.value);
    } else {
      currentTd = collectTd(formPane, sidePane, currentTd);
    }
    return formatThingDescription(currentTd);
  };

  saveBuffer.value = formatThingDescription(currentTd);
  session = await createFamilyTextSession({ filePath, host:container, textarea:saveBuffer, bytes, mode:'ThingDescriptionEditing',
    getLiveContent:getText, prepareSave:() => { saveBuffer.value = getText(); } });
  root.inert = false;

  const backButton = document.createElement("button");
  backButton.type = "button";
  backButton.dataset.action = "back-form";
  backButton.textContent = "Back to Graphical Editor";
  backButton.style.cssText = "align-self:flex-start;display:none;";
  root.insertBefore(backButton, jsonPane);
  const observer = new MutationObserver(() => {
    backButton.style.display = jsonPane.style.display === "none" ? "none" : "inline-block";
  });
  observer.observe(jsonPane, { attributes: true, attributeFilter: ["style"] });
  container.__nvActiveEditorCleanup = () => { observer.disconnect(); session.destroy(); };

  setStatus(session.formatError() || (bytes === null ? 'New Thing Description' : 'Thing Description loaded'));
  return session;
}

// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/GerberFamilyEditor.mjs
// Graphical editor for Gerber RS-274X and Excellon drill files.

import { createGerberCanvasView } from "/Gerber/GerberCanvasRenderer.mjs";
import { createStarterBoardSource, formatBoardSummary, parseBoardFile } from "/Gerber/GerberParser.mjs";
import {
  ensureNodevisionState,
  fetchArrayBuffer,
  resetEditorHooks,
} from "./FamilyEditorCommon.mjs";
import { createFamilyTextSession } from './FamilyTextSession.mjs';

import { button, setStatus, renderDiagnostics, shapeText, renderStats, dispatchSaved } from './GerberFamilyView.mjs';

export async function renderEditor(filePath, container) {
  resetEditorHooks();
  ensureNodevisionState("GerberEditing");

  container.innerHTML = "";
  container.style.alignItems = "stretch";
  container.style.justifyContent = "stretch";

  const root = document.createElement("div");
  root.style.cssText = [
    "width:100%",
    "height:100%",
    "min-height:360px",
    "display:flex",
    "flex-direction:column",
    "background:#f0f2f0",
    "color:#202124",
    "font:12px/1.4 ui-sans-serif, system-ui, sans-serif",
    "overflow:hidden",
  ].join(";");

  const toolbar = document.createElement("div");
  toolbar.style.cssText = [
    "display:flex",
    "align-items:center",
    "gap:8px",
    "padding:8px",
    "border-bottom:1px solid rgba(60,64,67,0.18)",
    "background:#f9faf7",
    "flex:0 0 auto",
  ].join(";");

  const title = document.createElement("div");
  title.textContent = filePath;
  title.style.cssText = "font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:140px;max-width:34%;";

  const status = document.createElement("div");
  status.style.cssText = "flex:1;color:#4c5550;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;";
  status.textContent = "Loading";

  const workbench = document.createElement("div");
  workbench.style.cssText = [
    "flex:1",
    "min-height:0",
    "display:grid",
    "grid-template-columns:minmax(320px,1.15fr) minmax(300px,0.85fr)",
    "gap:0",
    "overflow:hidden",
  ].join(";");

  const previewColumn = document.createElement("div");
  previewColumn.style.cssText = "display:flex;flex-direction:column;min-width:0;min-height:0;border-right:1px solid rgba(60,64,67,0.18);";

  const canvasHost = document.createElement("div");
  canvasHost.style.cssText = "position:relative;flex:1;min-height:220px;overflow:hidden;";

  const previewFooter = document.createElement("div");
  previewFooter.style.cssText = [
    "display:grid",
    "grid-template-columns:1fr 1fr",
    "gap:12px",
    "padding:8px",
    "border-top:1px solid rgba(60,64,67,0.18)",
    "background:#f9faf7",
    "min-height:92px",
    "overflow:auto",
  ].join(";");

  const statsHost = document.createElement("div");
  const selectionHost = document.createElement("div");
  selectionHost.textContent = "No selection";
  previewFooter.append(statsHost, selectionHost);
  previewColumn.append(canvasHost, previewFooter);

  const sourceColumn = document.createElement("div");
  sourceColumn.style.cssText = "display:flex;flex-direction:column;min-width:0;min-height:0;background:#ffffff;";

  const sourceHeader = document.createElement("div");
  sourceHeader.style.cssText = [
    "display:flex",
    "align-items:center",
    "justify-content:space-between",
    "gap:8px",
    "padding:8px 10px",
    "border-bottom:1px solid rgba(60,64,67,0.18)",
    "background:#ffffff",
  ].join(";");
  const sourceTitle = document.createElement("div");
  sourceTitle.textContent = "Source";
  sourceTitle.style.fontWeight = "650";
  const sourceMeta = document.createElement("div");
  sourceMeta.style.cssText = "color:#5f6b63;white-space:nowrap;";
  sourceHeader.append(sourceTitle, sourceMeta);

  const textarea = document.createElement("textarea");
  textarea.id = "gerber-source-editor";
  textarea.spellcheck = false;
  textarea.style.cssText = [
    "flex:1",
    "min-height:0",
    "width:100%",
    "resize:none",
    "box-sizing:border-box",
    "border:0",
    "outline:0",
    "padding:12px",
    "font:12px/1.45 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    "color:#151917",
    "background:#ffffff",
    "tab-size:2",
  ].join(";");

  const diagnosticsHost = document.createElement("div");
  diagnosticsHost.style.cssText = [
    "flex:0 0 116px",
    "overflow:auto",
    "padding:8px 10px",
    "border-top:1px solid rgba(60,64,67,0.18)",
    "background:#fbfbf9",
    "color:#202124",
  ].join(";");

  sourceColumn.append(sourceHeader, textarea, diagnosticsHost);
  workbench.append(previewColumn, sourceColumn);

  let renderer = null;
  let model = null;
  let session = null;
  let parseTimer = null;
  let starterButton = null;

  async function saveCurrent(path = filePath, { notify = false } = {}) {
    if (!session) throw Error('Document has not loaded.');
    const saved = await session.save(path);
    if (saved) {
      setStatus(status, `Saved ${path}`, "saved");
      if (notify) dispatchSaved(path);
    }
    return saved;
  }

  function parseAndRender() {
    try {
      model = parseBoardFile(textarea.value, filePath);
      sourceMeta.textContent = `${textarea.value.length.toLocaleString()} chars`;
      setStatus(status, session?.formatError() || (model.sourceEmpty ? "Empty source" : session?.isDirty() ? "Unsaved" : "Loaded") + " | " + formatBoardSummary(model));
      if (starterButton) starterButton.hidden = !model.sourceEmpty;
      renderDiagnostics(diagnosticsHost, model.diagnostics);
      renderStats(statsHost, model);
      if (renderer) renderer.setModel(model);
      else renderer = createGerberCanvasView(canvasHost, model, { theme: "dark" });
    } catch (err) {
      setStatus(status, err?.message || String(err), "error");
      renderDiagnostics(diagnosticsHost, [{ severity: "error", message: err?.message || String(err) }]);
    }
  }

  function scheduleParse() {
    window.clearTimeout(parseTimer);
    parseTimer = window.setTimeout(parseAndRender, 180);
  }

  function applyStarterSource() {
    textarea.value = createStarterBoardSource(filePath);
    textarea.dispatchEvent(new Event('input', { bubbles:true }));
    parseAndRender();
    textarea.focus();
  }

  starterButton = button("Starter", "Insert starter source", applyStarterSource);

  toolbar.append(
    title,
    status,
    button("Save", "Save board source", () => saveCurrent(filePath, { notify: true }).catch((err) => setStatus(status, err?.message || String(err), "error"))),
    starterButton,
    button("Fit", "Fit board to view", () => renderer?.fit()),
    button("-", "Zoom out", () => renderer?.zoomOut()),
    button("+", "Zoom in", () => renderer?.zoomIn()),
    button("Light", "Light canvas theme", () => renderer?.setTheme("light")),
    button("Dark", "Dark canvas theme", () => renderer?.setTheme("dark")),
  );

  root.append(toolbar, workbench);
  container.appendChild(root);

  canvasHost.addEventListener("nodevision:gerber-shape-selected", (event) => {
    selectionHost.textContent = shapeText(event.detail?.shape);
  });

  try {
    const bytes = await fetchArrayBuffer(filePath);
    textarea.value = new TextDecoder().decode(bytes);
    session = await createFamilyTextSession({ filePath, host:container, textarea, bytes, mode:'GerberEditing' });
    parseAndRender();
  } catch (err) {
    setStatus(status, `Load failed: ${err?.message || err}`, "error");
    textarea.value = "";
    renderDiagnostics(diagnosticsHost, [{ severity: "error", message: err?.message || String(err) }]);
  }

  textarea.addEventListener("input", scheduleParse);

  container.__nvActiveEditorCleanup = () => {
    window.clearTimeout(parseTimer);
    renderer?.destroy();
    session?.destroy();
  };
  return session;
}

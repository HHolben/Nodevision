// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/USDeditor.mjs
// Source-first USD editor with a live scene preview.

import {
  resetEditorHooks,
  ensureNodevisionState,
  createBaseLayout,
  fetchArrayBuffer,
  fileExt,
} from "./FamilyEditorCommon.mjs";
import { updateToolbarState } from "/panels/createToolbar.mjs";
import { createUSDSceneViewer, DEFAULT_USDA_SCENE } from "/PanelInstances/ViewPanels/FileViewers/USDSceneRuntime.mjs";
import { createFamilyTextSession } from './FamilyTextSession.mjs';
import { createFamilyBinarySession } from './FamilyBinarySession.mjs';

const USD_TEXT_EXTS = new Set(["usd", "usda"]);
const textDecoder = new TextDecoder("utf-8", { fatal: false });

function isLikelyText(bytes) {
  const sample = bytes.slice(0, Math.min(bytes.length, 2048));
  if (!sample.length) return true;
  let suspicious = 0;
  for (const byte of sample) {
    if (byte === 0) return false;
    if (byte < 9 || (byte > 13 && byte < 32)) suspicious += 1;
  }
  return suspicious / sample.length < 0.08;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Unable to read replacement file."));
    reader.readAsDataURL(file);
  });
}

function buildToolbar({ textarea, viewer, status, filePath }) {
  const bar = document.createElement("div");
  bar.style.cssText = "display:flex;gap:8px;align-items:center;flex-wrap:wrap;";

  const previewBtn = document.createElement("button");
  previewBtn.type = "button";
  previewBtn.textContent = "Reload Preview";
  previewBtn.style.cssText = "font:12px monospace;padding:6px 10px;border:1px solid #334155;background:#f8fafc;color:#111827;cursor:pointer;border-radius:5px;";
  previewBtn.addEventListener("click", () => {
    viewer.loadFromText(textarea.value);
    status.textContent = "Preview reloaded";
  });

  const sampleBtn = document.createElement("button");
  sampleBtn.type = "button";
  sampleBtn.textContent = "Sample Scene";
  sampleBtn.style.cssText = previewBtn.style.cssText;
  sampleBtn.addEventListener("click", () => {
    textarea.value = DEFAULT_USDA_SCENE;
    viewer.loadFromText(textarea.value);
    status.textContent = "Sample USD scene loaded";
    textarea.dispatchEvent(new Event('input', { bubbles:true }));
  });

  const pathLabel = document.createElement("span");
  pathLabel.textContent = filePath;
  pathLabel.style.cssText = "min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#475569;font:12px monospace;";

  bar.append(previewBtn, sampleBtn, pathLabel);
  return bar;
}

async function renderBinaryEditor({ filePath, bytes, body, status, host }) {
  body.style.cssText = "flex:1;min-height:0;overflow:auto;";

  const panel = document.createElement("section");
  panel.style.cssText = "display:flex;flex-direction:column;gap:10px;border:1px solid #cbd5e1;border-radius:8px;padding:12px;background:#f8fafc;color:#1f2933;font:13px/1.45 system-ui,sans-serif;";

  const summary = document.createElement("div");
  summary.textContent = `Binary USD file: ${bytes.length.toLocaleString()} bytes`;

  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".usd,.usda,.usdc";

  const replaceState = document.createElement("div");
  replaceState.style.cssText = "font:12px monospace;color:#475569;";
  replaceState.textContent = "No replacement file loaded.";

  panel.append(summary, input, replaceState);
  body.appendChild(panel);

  let replacementBase64 = "";
  let selection = 0;
  const session = await createFamilyBinarySession({ filePath, host, bytes, mode:'USDediting', content:() => replacementBase64 });
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;
    const current = ++selection;
    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (current !== selection || host.__nvFamilyBinaryContext !== session) return;
      replacementBase64 = dataUrl.split(",")[1] || "";
      session.changed();
      replaceState.textContent = `Ready to replace with ${file.name} (${file.size.toLocaleString()} bytes)`;
      status.textContent = "Replacement loaded. Use File -> Save to apply.";
    } catch (error) { status.textContent = `Replacement failed: ${error.message}`; }
  });
  status.textContent = "Binary USD preview unavailable. Replacement editing is active.";
  return session;
}

async function renderTextEditor({ filePath, bytes, body, status, host }) {
  body.style.cssText = "flex:1;min-height:0;overflow:hidden;";

  const layout = document.createElement("section");
  layout.style.cssText = "height:100%;min-height:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:10px;";

  const sourceCol = document.createElement("div");
  sourceCol.style.cssText = "display:flex;flex-direction:column;min-height:0;gap:8px;";

  const previewCol = document.createElement("div");
  previewCol.style.cssText = "display:flex;min-width:0;min-height:0;position:relative;overflow:hidden;border:1px solid #2f3a48;border-radius:8px;";

  const textarea = document.createElement("textarea");
  textarea.id = "markdown-editor";
  textarea.value = textDecoder.decode(bytes);
  textarea.spellcheck = false;
  textarea.style.cssText = [
    "flex:1",
    "min-height:0",
    "width:100%",
    "resize:none",
    "padding:12px",
    "box-sizing:border-box",
    "font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace",
    "border:1px solid #cbd5e1",
    "border-radius:8px",
    "background:#ffffff",
    "color:#111827",
  ].join(";");

  sourceCol.appendChild(textarea);
  layout.append(sourceCol, previewCol);
  body.appendChild(layout);

  const viewer = createUSDSceneViewer(previewCol, { minHeight: "320px", background: "#151a20" });
  sourceCol.insertBefore(buildToolbar({ textarea, viewer, status, filePath }), textarea);

  let previewTimer = 0;
  const schedulePreview = () => {
    window.clearTimeout(previewTimer);
    previewTimer = window.setTimeout(() => {
      viewer.loadFromText(textarea.value);
      status.textContent = "Preview updated";
    }, 260);
  };

  textarea.addEventListener("input", () => {
    schedulePreview();
  });
  const session = await createFamilyTextSession({ filePath, host, textarea, bytes, mode:'USDediting' });

  body.closest?.(".panel-cell")?.setAttribute("data-current-file-path", filePath);
  body.__nvUsdEditorDispose = () => {
    window.clearTimeout(previewTimer);
    viewer.dispose();
  };
  viewer.loadFromText(textarea.value);
  status.textContent = session.formatError() ? `${session.formatError()} Use an encoding-aware editor to edit this file.` : "USD source loaded";
  return session;
}

export async function renderEditor(filePath, container) {
  resetEditorHooks();
  ensureNodevisionState("USDediting");
  window.NodevisionState = window.NodevisionState || {};
  window.NodevisionState.activePanelType = "GraphicalEditor";
  window.NodevisionState.selectedFile = filePath;
  window.NodevisionState.activeEditorFilePath = filePath;
  window.currentActiveFilePath = filePath;
  window.filePath = filePath;
  window.__nvMarkdownActivePath = filePath;
  updateToolbarState({
    currentMode: "USDediting",
    activePanelType: "GraphicalEditor",
    selectedFile: filePath,
    activeEditorFilePath: filePath,
    activeActionHandler: null,
    fileIsDirty: false,
  });

  if (typeof container.__nvUsdEditorCleanup === "function") {
    try {
      container.__nvUsdEditorCleanup();
    } catch (err) {
      console.warn("[USDeditor] Previous editor cleanup failed:", err);
    }
  }
  container.__nvUsdEditorCleanup = null;

  const { status, body } = createBaseLayout(container, `USD Editor - ${filePath}`);

  try {
    const buffer = await fetchArrayBuffer(filePath);
    const bytes = new Uint8Array(buffer);
    const ext = fileExt(filePath);
    const canEditAsText = USD_TEXT_EXTS.has(ext) || isLikelyText(bytes);

    if (!canEditAsText) {
      const session = await renderBinaryEditor({ filePath, bytes, body, status, host:container });
      container.__nvActiveEditorCleanup = () => {
        session.destroy();
        container.__nvUsdEditorCleanup = null;
      };
      return session;
    }

    const session = await renderTextEditor({ filePath, bytes, body, status, host:container });
    container.__nvUsdEditorCleanup = () => {
      body.__nvUsdEditorDispose?.();
      session.destroy();
      container.__nvUsdEditorCleanup = null;
    };
    container.__nvActiveEditorCleanup = container.__nvUsdEditorCleanup;
    return session;
  } catch (err) {
    body.innerHTML = `<div style="color:#b00020;font:13px monospace;">Failed to load USD file: ${err?.message || err}</div>`;
    status.textContent = "Load failed";
  }
}

// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/DocumentFamilyEditor.mjs
// This file defines browser-side Document Family Editor logic for the Nodevision UI. It renders interface components and handles user interactions.
import {
  resetEditorHooks,
  ensureNodevisionState,
  createBaseLayout,
  fetchArrayBuffer,
  fileExt,
  countWords,
} from "./FamilyEditorCommon.mjs";
import { setWordCount } from "/StatusBar.mjs";
import { createFamilyTextSession } from './FamilyTextSession.mjs';
import { createFamilyBinarySession } from './FamilyBinarySession.mjs';
import { confirmWorkspace } from '/ui/modals/WorkspaceDialog.mjs';

const NOTEBOOK_BASE = "/Notebook";

function isLikelyText(ext) {
  return new Set(["txt", "md", "pgn", "ly", "musicxml", "mei", "csv", "tsv", "xml"]).has(ext);
}

export async function renderEditor(filePath, container) {
  resetEditorHooks();
  ensureNodevisionState("DocumentFamilyEditing");
  const { status, body } = createBaseLayout(container, `Document Editor — ${filePath}`);

  const ext = fileExt(filePath);
  const url = `${NOTEBOOK_BASE}/${filePath}`;

  try {
    const buffer = await fetchArrayBuffer(filePath);
    const bytes = new Uint8Array(buffer);
    let textSession, textarea, input, msg, cancelReplacement, selectionVersion = 0;

    if (ext === "pdf") {
      const iframe = document.createElement("iframe");
      iframe.src = url;
      iframe.style.cssText = "width:100%;height:100%;border:1px solid #c9c9c9;border-radius:8px;background:#fff;";
      body.appendChild(iframe);
      status.textContent = `PDF preview (${bytes.length.toLocaleString()} bytes)`;
      setWordCount(0);
    } else if (isLikelyText(ext) && bytes.length < 4 * 1024 * 1024) {
      const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
      textarea = document.createElement("textarea");
      textarea.id = "markdown-editor";
      textarea.value = text;
      textarea.spellcheck = false;
      textarea.style.cssText = [
        "width:100%",
        "height:100%",
        "min-height:260px",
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

      const updateCount = () => setWordCount(countWords(textarea.value));
      textarea.addEventListener("input", updateCount);
      textSession = await createFamilyTextSession({ filePath, host:container, textarea, bytes:buffer, mode:'DocumentFamilyEditing',
        onReplacementCleared:reason => { selectionVersion++; textarea.readOnly = false; input.value = ''; msg.textContent = 'No replacement file loaded.'; cancelReplacement.hidden = true; status.textContent = reason === 'saved' && textSession.formatError() ? `Replacement saved. ${textSession.formatError()} Use an encoding-aware editor to edit it.` : reason === 'saved' ? 'Replacement saved.' : 'Replacement cancelled.'; if (window.__nvActiveFamilyTextContext === textSession) updateCount(); } });
      status.textContent = textSession.formatError() ? `${textSession.formatError()} Use an encoding-aware editor to edit this file.` : "Document text mode";
      updateCount();
    } else {
      const note = document.createElement("div");
      note.style.cssText = "border:1px solid #c9c9c9;border-radius:8px;padding:12px;background:#fafafa;font:13px/1.45 monospace;";
      note.innerHTML = `
        <div>Preview available in file viewer. This editor supports replacement save.</div>
        <div>Size: ${bytes.length.toLocaleString()} bytes</div>
      `;
      body.appendChild(note);
      status.textContent = "Document binary mode";
      setWordCount(0);
    }

    let replacementBase64 = "";
    const binarySession = textSession ? null : await createFamilyBinarySession({ filePath, host:container, bytes:buffer, mode:'DocumentFamilyEditing', content:() => replacementBase64 });
    input = document.createElement("input");
    input.type = "file";
    input.style.cssText = "margin-top:10px;max-width:420px;";
    body.appendChild(input);

    msg = document.createElement("div");
    msg.style.cssText = "margin-top:8px;color:#666;font:12px monospace;";
    msg.textContent = "No replacement file loaded.";
    body.appendChild(msg);

    cancelReplacement = document.createElement('button');
    cancelReplacement.type = 'button'; cancelReplacement.textContent = 'Cancel replacement'; cancelReplacement.hidden = true;
    cancelReplacement.addEventListener('click', () => textSession?.cancelReplacement());
    body.appendChild(cancelReplacement);

    input.addEventListener("change", async () => {
      const f = input.files?.[0];
      if (!f) return;
      const selectedVersion = ++selectionVersion;
      let dataURL;
      try {
        dataURL = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error || new Error('Unable to read replacement file.'));
          reader.readAsDataURL(f);
        });
      } catch (error) {
        if (selectedVersion === selectionVersion) status.textContent = `Replacement load failed: ${error.message}`;
        return;
      }
      if (selectedVersion !== selectionVersion) return;
      const owner = textSession, previousText = textarea?.value;
      if (owner?.isDirty() && !await confirmWorkspace('Replace the current unsaved document with the selected file?', { title: 'Replace document', confirmText: 'Replace' })) { input.value = ''; return; }
      if (selectedVersion !== selectionVersion || (owner && (!owner.isActive() || textarea.value !== previousText))) return;
      replacementBase64 = String(dataURL).split(",")[1] || "";
      if (textSession) {
        if (!textSession.selectReplacement(replacementBase64)) return;
        textarea.readOnly = true; cancelReplacement.hidden = false;
      } else binarySession.changed();
      msg.textContent = `Ready: ${f.name} (${f.size.toLocaleString()} bytes)`;
      status.textContent = "Replacement loaded. Press Save.";
    });

    return textSession || binarySession;
  } catch (err) {
    body.innerHTML = `<div style="color:#b00020;font:13px monospace;">Failed to load document: ${err.message}</div>`;
    status.textContent = "Load failed";
    setWordCount(0);
  }
}

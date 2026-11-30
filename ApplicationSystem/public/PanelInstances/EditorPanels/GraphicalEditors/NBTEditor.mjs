// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/NBTEditor.mjs
// This module loads graphical NBT documents and connects each editable instance to the graphical editor lifecycle and save hooks.

import { NBTEditorLifecycle } from "./NBTEditorComponents/NBTEditorLifecycle.mjs";
import { loadGraphicalNbt } from "./NBTEditorComponents/NBTEditorPersistence.mjs";

function ensureStyles() {
  if (document.getElementById("nv-nbt-editor-styles")) return;
  const style = document.createElement("style");
  style.id = "nv-nbt-editor-styles";
  style.textContent = `
    .nv-nbt-editor { position:relative; width:100%; height:100%; min-height:0; background:#bfd1e5; color:#f4f7fb; font:13px system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; overflow:hidden; }
    .nv-nbt-viewport { position:absolute; inset:0; min-width:0; min-height:0; outline:none; background:#bfd1e5; }
    .nv-nbt-viewport canvas { display:block; width:100%; height:100%; }
    .nv-nbt-error { margin:12px; color:#b00020; }
  `;
  document.head.appendChild(style);
}


export async function renderEditor(filePath, editorDiv) {
  ensureStyles();
  editorDiv.innerHTML = "";
  try {
    const { nbt, gzip, revision } = await loadGraphicalNbt(filePath);
    const editor = new NBTEditorLifecycle(filePath, editorDiv, nbt, { gzip, revision });
    window.__nvActiveNBTEditor = editor;
    window.saveMDFile = (path = filePath) => editor.save(path);
    window.saveWYSIWYGFile = (path = filePath) => editor.save(path);
    editorDiv.__nvActiveEditorCleanup = () => editor.dispose();
  } catch (err) {
    console.error("[NBTEditor] Error:", err);
    const message = document.createElement("p");
    message.className = "nv-nbt-error";
    message.textContent = "Error: " + (err?.message || "Unable to open NBT editor");
    editorDiv.appendChild(message);
  }
}

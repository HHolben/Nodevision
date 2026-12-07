// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/GeoFamilyEditor.mjs
// This file defines browser-side Geo Family Editor logic for the Nodevision UI. It renders interface components and handles user interactions.
import {
  resetEditorHooks,
  ensureNodevisionState,
  createBaseLayout,
  fetchArrayBuffer,
  fileExt,
} from "./FamilyEditorCommon.mjs";
import { createFamilyTextSession } from './FamilyTextSession.mjs';
import { createFamilyBinarySession } from './FamilyBinarySession.mjs';

function detectText(bytes) {
  if (!bytes || bytes.length === 0) return true;
  let suspicious = 0;
  const sampleLen = Math.min(bytes.length, 4096);
  for (let i = 0; i < sampleLen; i += 1) {
    const b = bytes[i];
    if (b === 0) return false;
    if (b < 7 || (b > 14 && b < 32)) suspicious += 1;
  }
  return suspicious / sampleLen < 0.15;
}

export async function renderEditor(filePath, container) {
  resetEditorHooks();
  ensureNodevisionState("GeoFamilyEditing");

  if (fileExt(filePath) === "kml") {
    const { renderKMLEditor } = await import("/PanelInstances/ViewPanels/FileViewers/KML/KMLEditor.mjs");
    await renderKMLEditor(filePath, container, { mode: "editor" });
    return;
  }
  const { status, body } = createBaseLayout(container, `Geo Editor — ${filePath}`);

  try {
    const buffer = await fetchArrayBuffer(filePath);
    const bytes = new Uint8Array(buffer);
    const ext = fileExt(filePath);
    const isText = detectText(bytes) || ext === "geojson" || ext === "kml" || ext === "gpx";

    if (isText) {
      const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
      const textarea = document.createElement("textarea");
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

      const session = await createFamilyTextSession({ filePath, host:container, textarea, bytes:buffer, mode:'GeoFamilyEditing', validate:content => {
        if (ext === 'geojson' || ext === 'json') JSON.parse(content || '{}');
      } });

      status.textContent = session.formatError() ? `${session.formatError()} Use an encoding-aware editor to edit this file.` : `Geo text mode (${bytes.length.toLocaleString()} bytes)`;
      return session;
    }

    let replacementBase64 = "";
    const session = await createFamilyBinarySession({ filePath, host:container, bytes:buffer, mode:'GeoFamilyEditing', content:() => replacementBase64 });
    const panel = document.createElement("div");
    panel.style.cssText = "border:1px solid #c9c9c9;border-radius:8px;padding:12px;background:#fafafa;font:13px/1.45 monospace;";
    panel.innerHTML = `
      <div><strong>Binary geodata</strong> (${bytes.length.toLocaleString()} bytes)</div>
      <div>Use replacement upload and Save to edit this file.</div>
    `;
    body.appendChild(panel);

    const input = document.createElement("input");
    input.type = "file";
    input.style.cssText = "margin-top:10px;max-width:420px;";
    panel.appendChild(input);

    const msg = document.createElement("div");
    msg.style.cssText = "margin-top:8px;color:#666;font:12px monospace;";
    msg.textContent = "No replacement file loaded.";
    panel.appendChild(msg);

    input.addEventListener("change", async () => {
      const f = input.files?.[0];
      if (!f) return;
      const dataURL = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(f);
      });
      replacementBase64 = String(dataURL).split(",")[1] || "";
      session.changed();
      msg.textContent = `Ready: ${f.name} (${f.size.toLocaleString()} bytes)`;
      status.textContent = "Replacement loaded. Press Save.";
    });

    status.textContent = "Geo binary mode";
    return session;
  } catch (err) {
    body.innerHTML = `<div style="color:#b00020;font:13px monospace;">Failed to load geofile: ${err.message}</div>`;
    status.textContent = "Load failed";
  }
}

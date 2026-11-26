// Nodevision/ApplicationSystem/public/GraphManagement/DirectoryAppearancePanelStyles.mjs
// This module installs the shared presentation styles for directory appearance controls.

export function ensureDirectoryAppearancePanelStyles() {
  if (document.getElementById("nv-directory-appearance-panel-controls-styles")) return;
  const style = document.createElement("style");
  style.id = "nv-directory-appearance-panel-controls-styles";
  style.textContent = `
    .nv-directory-appearance-panel-controls {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      padding: 6px 8px;
      border-top: 1px solid rgba(148, 163, 184, 0.45);
      border-bottom: 1px solid rgba(148, 163, 184, 0.45);
      background: rgba(248, 250, 252, 0.92);
      color: #172033;
      font: 12px system-ui, -apple-system, Segoe UI, sans-serif;
      box-sizing: border-box;
    }
    .nv-directory-appearance-panel-controls strong,
    .nv-directory-appearance-panel-controls label {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
      font-weight: 600;
    }
    .nv-directory-appearance-panel-controls input[type="color"] {
      width: 28px;
      height: 22px;
      padding: 0;
      border: 1px solid #8a8f98;
      border-radius: 4px;
      background: transparent;
    }
    .nv-directory-appearance-panel-controls input[type="text"] {
      width: 82px;
      height: 22px;
      box-sizing: border-box;
      border: 1px solid #8a8f98;
      border-radius: 4px;
      padding: 2px 6px;
      background: #fff;
      color: #111827;
      font: 12px ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .nv-directory-appearance-panel-controls button {
      height: 22px;
      border: 1px solid #6b7280;
      border-radius: 4px;
      background: #f3f4f6;
      color: #111827;
      cursor: pointer;
      font: inherit;
      padding: 2px 7px;
    }
    .nv-directory-appearance-panel-path {
      max-width: min(240px, 42vw);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .nv-directory-appearance-panel-status {
      color: #4b5563;
      min-width: 78px;
    }
  `;
  document.head.appendChild(style);
}


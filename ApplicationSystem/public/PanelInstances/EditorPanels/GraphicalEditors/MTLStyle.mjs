// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MTLStyle.mjs
// Provide styles for the material library editor.
import { materialDetailStyle } from "./MTLDetailStyle.mjs";
export function editorCss() {
  return `
    <style>
      .nv-mtl-editor,
      .nv-mtl-editor * { box-sizing: border-box; }
      .nv-mtl-editor {
        width: 100%;
        height: 100%;
        min-height: 480px;
        display: grid;
        grid-template-rows: auto minmax(0, 1fr);
        background: #f5f7f8;
        color: #172026;
        font: 13px/1.45 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      .nv-mtl-editor-toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding: 10px 12px;
        border-bottom: 1px solid #ced7de;
        background: #ffffff;
      }
      .nv-mtl-editor-title { min-width: 0; }
      .nv-mtl-editor-title h2 {
        margin: 0;
        font-size: 16px;
        line-height: 1.25;
        overflow-wrap: anywhere;
      }
      .nv-mtl-editor-title p {
        margin: 3px 0 0;
        color: #5f6c76;
        font-size: 12px;
      }
      .nv-mtl-editor-actions {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        justify-content: flex-end;
      }
      .nv-mtl-editor-actions button,
      .nv-mtl-delete {
        border: 1px solid #aebbc4;
        border-radius: 6px;
        background: #f7fafb;
        color: #1d2e38;
        min-height: 30px;
        padding: 5px 10px;
        font: inherit;
        cursor: pointer;
      }
      .nv-mtl-editor-actions button:hover,
      .nv-mtl-delete:hover { background: #eef4f6; border-color: #6f8796; }
      .nv-mtl-editor-body {
        min-height: 0;
        display: grid;
        grid-template-columns: 230px minmax(340px, 1fr) minmax(280px, 36%);
        overflow: hidden;
      }
      .nv-mtl-material-list,
      .nv-mtl-material-editor,
      .nv-mtl-raw-pane {
        min-height: 0;
        overflow: auto;
      }
      .nv-mtl-material-list {
        border-right: 1px solid #ced7de;
        background: #ffffff;
        padding: 8px;
      }
      .nv-mtl-material-button {
        width: 100%;
        min-width: 0;
        display: grid;
        grid-template-columns: 24px minmax(0, 1fr);
        align-items: center;
        gap: 8px;
        border: 1px solid transparent;
        border-radius: 7px;
        background: transparent;
        color: #172026;
        min-height: 36px;
        padding: 5px 7px;
        text-align: left;
        font: inherit;
        cursor: pointer;
      }
      .nv-mtl-material-button:hover { background: #f0f4f6; }
      .nv-mtl-material-button.is-active { border-color: #7890a0; background: #e9f1f4; }
      .nv-mtl-list-swatch {
        width: 22px;
        height: 22px;
        border: 1px solid #9aa7b0;
        border-radius: 5px;
      }
      .nv-mtl-list-name {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      ${materialDetailStyle}
    </style>
  `;
}

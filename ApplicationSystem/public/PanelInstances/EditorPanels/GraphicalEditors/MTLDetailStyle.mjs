// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MTLDetailStyle.mjs
// Provide form and detail styles for the material editor.
export const materialDetailStyle = `
      .nv-mtl-material-editor {
        padding: 12px;
      }
      .nv-mtl-form {
        display: grid;
        grid-template-columns: repeat(2, minmax(180px, 1fr));
        gap: 10px;
      }
      .nv-mtl-field {
        min-width: 0;
        display: grid;
        gap: 5px;
        color: #44515a;
        font-weight: 650;
      }
      .nv-mtl-field-full { grid-column: 1 / -1; }
      .nv-mtl-field input,
      .nv-mtl-field select,
      .nv-mtl-raw-pane textarea {
        width: 100%;
        min-width: 0;
        border: 1px solid #b9c5cc;
        border-radius: 6px;
        background: #ffffff;
        color: #111820;
        padding: 7px 8px;
        font: 13px/1.35 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      }
      .nv-mtl-color-field {
        grid-template-columns: 1fr 44px repeat(3, minmax(54px, 1fr));
        align-items: end;
      }
      .nv-mtl-color-field span { grid-column: 1 / -1; }
      .nv-mtl-color-field input[type="color"] {
        height: 34px;
        padding: 2px;
      }
      .nv-mtl-custom-lines {
        margin-top: 12px;
        border: 1px solid #ced7de;
        border-radius: 8px;
        background: #ffffff;
      }
      .nv-mtl-custom-lines pre {
        margin: 0;
        max-height: 140px;
        overflow: auto;
        padding: 8px;
        background: #111820;
        color: #edf3f7;
        border-radius: 0 0 8px 8px;
        white-space: pre-wrap;
        font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      }
      .nv-mtl-pane-title {
        padding: 8px 10px;
        border-bottom: 1px solid #d7e0e5;
        color: #44515a;
        font-weight: 700;
      }
      .nv-mtl-delete {
        margin-top: 12px;
        color: #8c1d18;
        border-color: #d1aaa6;
        background: #fff8f7;
      }
      .nv-mtl-raw-pane {
        display: grid;
        grid-template-rows: auto minmax(0, 1fr);
        border-left: 1px solid #ced7de;
        background: #ffffff;
      }
      .nv-mtl-raw-pane textarea {
        height: 100%;
        resize: none;
        border: 0;
        border-radius: 0;
        background: #111820;
        color: #edf3f7;
        padding: 12px;
        white-space: pre;
        overflow: auto;
      }
      .nv-mtl-empty,
      .nv-mtl-error {
        padding: 12px;
        color: #6a747c;
      }
      .nv-mtl-error { color: #8c1d18; }
      @media (max-width: 980px) {
        .nv-mtl-editor-body { grid-template-columns: 190px minmax(0, 1fr); }
        .nv-mtl-raw-pane { grid-column: 1 / -1; min-height: 240px; border-left: 0; border-top: 1px solid #ced7de; }
      }
      @media (max-width: 660px) {
        .nv-mtl-editor-body { grid-template-columns: minmax(0, 1fr); }
        .nv-mtl-material-list { border-right: 0; border-bottom: 1px solid #ced7de; max-height: 180px; }
        .nv-mtl-form { grid-template-columns: minmax(0, 1fr); }
        .nv-mtl-color-field { grid-template-columns: 44px repeat(3, minmax(54px, 1fr)); }
      }
`;

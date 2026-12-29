// Nodevision/ApplicationSystem/public/ToolbarCallbacks/insert/insertParagraph.mjs
// This callback inserts a paragraph in the active HTML editor through the shared block insertion mechanism.
import { insertIntoContentEditable } from "./utils/insertHelpers.mjs";

export default function insertParagraph() {
  const editor = window.NodevisionState?.currentMode === 'IoTFirmwareEditing' ? (window.NodevisionIoTContext?.isActive?.() && window.NodevisionIoTContext?.getHtmlEditorRoot?.()) : window.__nvActiveHtmlEditorContext?.editorElement;
  if (editor) return insertIntoContentEditable(editor, "p", "Paragraph");
}

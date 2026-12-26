// Preserve the legacy Blockly editor for sketches that already contain its workspace.
import { fetchArrayBuffer } from './FamilyEditorCommon.mjs';
import { hasLegacyArduinoBlocks } from './ArduinoWebResources.mjs';
import { getOpenArduinoDocumentSource } from './ArduinoDocumentSession.mjs';
export async function renderEditor(filePath, container, options = {}) {
  const openSource = await getOpenArduinoDocumentSource(filePath);
  const text = openSource ?? new TextDecoder().decode(await fetchArrayBuffer(filePath));
  const editor = openSource === null && hasLegacyArduinoBlocks(text)
    ? await import('./ArduinoBlocksEditor.mjs') : await import('./IoTFirmwareEditor.mjs');
  if (!container.isConnected || container.dataset.nvGraphicalEditorPath !== filePath) return;
  return editor.renderEditor(filePath, container, options);
}

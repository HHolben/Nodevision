// Ordinary Arduino source views must use the same document owner as their
// graphical views. Legacy Blockly documents retain the existing Code Editor.
export async function usesSharedArduinoSource(filePath) {
  if (!/(?:\.ino|\.nodevision\.iot\.cpp)$/i.test(filePath || '')) return false;
  try {
    const [{ getOpenArduinoDocumentSource }, { fetchArrayBuffer }, { hasLegacyArduinoBlocks }] = await Promise.all([
      import('../GraphicalEditors/ArduinoDocumentSession.mjs'),
      import('../GraphicalEditors/FamilyEditorCommon.mjs'),
      import('../GraphicalEditors/ArduinoWebResources.mjs'),
    ]);
    const open = await getOpenArduinoDocumentSource(filePath);
    if (open !== null) return true;
    return !hasLegacyArduinoBlocks(new TextDecoder().decode(await fetchArrayBuffer(filePath)));
  } catch {
    // Leave normal Code Editor loading/error handling in charge for unreadable files.
    return false;
  }
}

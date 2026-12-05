// Nodevision/ApplicationSystem/public/utils/reloadGraphicalDocument.mjs
// This module reloads only the owning graphical editor after the user explicitly confirms discarding its unsaved changes. The editor's normal load path obtains the new content and matching revision together.

// Resolve the owning host before replacing its editor instance.
export function createGraphicalReload(filePath, getElement) {
  return async () => {
    const element = getElement();
    const host = element?.closest?.('[data-nv-graphical-editor-root]');
    if (!host?.isConnected) throw Error('The editor is no longer available; reopen the document to reload it.');
    const { updateGraphicalEditor } = await import('/PanelInstances/EditorPanels/GraphicalEditorParts/UpdateGraphicalEditor.mjs');
    await updateGraphicalEditor(filePath, { force: true, host, allowDirtyHtmlReplacement: true });
    if (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(host)) host.__nvMidiEditorContext?.activate?.();
  };
}

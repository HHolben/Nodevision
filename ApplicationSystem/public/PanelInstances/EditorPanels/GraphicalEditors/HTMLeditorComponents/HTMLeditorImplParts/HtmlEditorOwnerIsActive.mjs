// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HTMLeditorImplParts/HtmlEditorOwnerIsActive.mjs
// Check that an HTML editor still owns the active panel before starting a save.
export function htmlEditorOwnerIsActive(session) {
  const editor = session?.wysiwyg, cell = editor?.closest?.('.panel-cell');
  return Boolean(editor?.isConnected && !session.htmlEditorDisposed && session.isCurrentRender() &&
    window.__nvActiveHtmlEditorContext === session.htmlEditorContext &&
    (!cell || !window.activeCell || window.activeCell === cell) &&
    (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(editor)));
}

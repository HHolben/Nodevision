// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameReplacement.mjs
// This module coordinates user-requested frame replacement while preserving the owning canonical session.

export function createHtmlFrameReplacement({ surface, begin, bind, complete, fail, disposed }) {
  return async () => {
    begin();
    try {
      await surface.replace();
      if (disposed()) throw new Error('The frame editor is disposed.');
      bind(); complete();
    } catch (error) {
      if (!disposed()) fail(error);
      throw error;
    }
  };
}

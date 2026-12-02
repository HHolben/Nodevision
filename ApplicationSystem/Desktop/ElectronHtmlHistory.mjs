// Nodevision/ApplicationSystem/Desktop/ElectronHtmlHistory.mjs
// This module routes desktop Undo and Redo to an active HTML journal before asking Chromium, whose native command availability does not describe editor-owned history.
export function installElectronHtmlHistory(webContents) {
  const original = { undo: webContents.undo.bind(webContents), redo: webContents.redo.bind(webContents) };
  for (const direction of ['undo', 'redo']) {
    webContents[direction] = async () => {
      if (webContents.isDestroyed()) return;
      const handled = await webContents.executeJavaScript(`(() => {
        const context = window.__nvActiveHtmlEditorContext;
        if (window.NodevisionState?.currentMode === 'HTMLediting' && context?.ownsRevisionSave && context.history) {
          try { context.history[${JSON.stringify(direction)}](); } catch (error) { console.warn('HTML history refused:', error); }
          return true;
        }
        return Boolean(window.__nvDispatchHtmlHistory?.(${JSON.stringify(direction)}));
      })()`).catch(() => true);
      if (!handled && !webContents.isDestroyed()) original[direction]();
    };
  }
  return original;
}

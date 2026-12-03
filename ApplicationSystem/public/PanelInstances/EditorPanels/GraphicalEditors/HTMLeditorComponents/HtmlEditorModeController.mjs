// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlEditorModeController.mjs
// This module switches the owning HTML editor between its existing surfaces without discarding unsaved changes or interrupting a save.
import { registerHtmlLiveContent } from './HtmlLiveContent.mjs';

export function createHtmlEditorModeController(container, mount) {
  let mode = null, cleanup = null, disposed = false, switching = false;
  async function open(next) {
    const release = await mount(next);
    if (disposed) { release?.(); return; }
    cleanup = release;
    const context = container.__nvHtmlEditorContext;
    if (!context) { release?.(); cleanup = null; throw Error('The HTML editor did not initialize its document context.'); }
    mode = next;
    context.editingSurface = mode;
    context.switchEditingSurface = change;
    container.dataset.nvHtmlEditingSurface = mode;
    if (mode === 'full') {
      const label = container.ownerDocument.createElement('div');
      label.textContent = 'HTML editor: Full';
      label.setAttribute('data-html-editor-mode', 'full');
      label.style.cssText = 'flex:none;font-size:11px;padding:2px 8px;opacity:.75';
      container.querySelector('#editor-root')?.prepend(label);
    }
  }
  async function change(next) {
    if (!['full', 'isolated-basic'].includes(next)) throw Error('Unknown HTML editing mode.');
    if (disposed || switching) throw Error('The HTML editor is changing; wait and try again.');
    if (next === mode) return;
    const context = container.__nvHtmlEditorContext;
    if (!context || context.isSaving) throw Error('Wait for the current save to finish before changing HTML editing mode.');
    if (context.isDirty) throw Error('Save your changes before changing HTML editing mode.');
    switching = true;
    try {
      const hadLiveProvider = Boolean(container.__nvGraphicalLiveCleanup);
      container.__nvGraphicalLiveCleanup?.();
      cleanup?.(); cleanup = null;
      mode = null; delete container.dataset.nvHtmlEditingSurface;
      await open(next);
      if (hadLiveProvider && !disposed) registerHtmlLiveContent(container, container.__nvHtmlEditorContext);
    } catch (error) {
      if (!disposed) {
        const message = container.ownerDocument.createElement('div');
        message.setAttribute('role', 'alert');
        message.textContent = `Could not open the selected HTML editor: ${error.message}. Reopen the document to retry.`;
        container.replaceChildren(message);
      }
      throw error;
    } finally { switching = false; }
  }
  return {
    async start(initial) { await open(initial); return () => this.dispose(); },
    dispose() { if (disposed) return; disposed = true; cleanup?.(); cleanup = null; delete container.dataset.nvHtmlEditingSurface; }
  };
}

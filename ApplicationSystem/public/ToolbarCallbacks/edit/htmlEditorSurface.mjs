// Nodevision/ApplicationSystem/public/ToolbarCallbacks/edit/htmlEditorSurface.mjs
// This module changes only the active HTML editor's surface and reports blocked switches without discarding edits.
import { alertWorkspace } from '/ui/modals/WorkspaceDialog.mjs';
export async function setHtmlEditorSurface(mode) {
  const context = window.activeCell?.__nvHtmlEditorContext || window.__nvActiveHtmlEditorContext;
  if (typeof context?.switchEditingSurface !== 'function') { await alertWorkspace('Open an HTML document before changing editor mode.'); return; }
  try { await context.switchEditingSurface(mode); }
  catch (error) { await alertWorkspace(`Could not change HTML editor mode: ${error.message}`); }
}

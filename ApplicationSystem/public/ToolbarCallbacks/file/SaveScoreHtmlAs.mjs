// Nodevision/ApplicationSystem/public/ToolbarCallbacks/file/SaveScoreHtmlAs.mjs
// This command saves a separate copy of an active graphical HTML score document after rebasing supported Notebook-relative references. It never replaces an existing destination or changes the active source document.
import { showInputDialog } from '/ui/modals/InputDialog.mjs';
import { alertWorkspace } from '/ui/modals/WorkspaceDialog.mjs';
import { activeHtmlEditorContext } from './saveFile/EditorContext.mjs';
import { saveHtmlScoreCopy } from '/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlScoreSaveCopy.mjs';
export default async function saveScoreHtmlAs() {
  try {
    const context = activeHtmlEditorContext();
    if (!context) throw Error('Open a linked score document in the graphical HTML editor.');
    const path = await showInputDialog({ title: 'Save Score HTML Copy', description: 'Enter a new Notebook-relative HTML path. The destination directory must exist and existing files are not overwritten.', defaultValue: context.filePath.replace(/(\.html?)$/i, ' copy$1'), confirmText: 'Save copy', cancelText: 'Cancel', returnTrimmed: true });
    if (!path) return;
    if (activeHtmlEditorContext() !== context) throw Error('The active editor changed; select the score again before saving a copy.');
    const saved = await saveHtmlScoreCopy(context, path);
    await alertWorkspace(`Saved HTML copy: ${saved}`, { title: 'Save Score HTML Copy' });
  } catch (error) { await alertWorkspace(`Could not save HTML copy: ${error.message}`, { title: 'Save Score HTML Copy' }); }
}

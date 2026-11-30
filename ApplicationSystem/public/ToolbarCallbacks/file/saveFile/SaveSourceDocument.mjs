// Nodevision/ApplicationSystem/public/ToolbarCallbacks/file/saveFile/SaveSourceDocument.mjs
// This module conditionally saves a source editor's captured contents using that editor instance's loaded revision. It advances only the owning session and leaves later edits dirty.
import { saveDocumentRevision, sameDocumentPath } from '/utils/documentRevision.mjs';

// Retain the exact session and model revision across asynchronous save requests.
export async function saveSourceDocument(editor, payload) {
  const session = editor?.__nvCodeRevisionSession;
  if (!session || !sameDocumentPath(session.filePath, payload.sourcePath)) throw Error('Source document revision is unavailable; reopen the editor before saving.');
  const version = editor.getModel?.()?.getAlternativeVersionId?.();
  const result = await saveDocumentRevision(payload, session.diskRevision, { onReload: session.reload });
  if (result.savedCopy || result.reloaded) return false;
  if (!/^[a-f0-9]{64}$/.test(result.revision || '')) throw Error('Saved revision is unavailable; reopen the document before saving again.');
  session.diskRevision = result.revision;
  return version === undefined || version === editor.getModel?.()?.getAlternativeVersionId?.();
}

// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlMidiScoreSource.mjs
// This file validates and resolves a document-relative MIDI reference within the Notebook boundary.
import { resolveNotebookReference } from '/utils/notebookPath.mjs';

export function resolveHtmlMidiScoreSource(sourcePath, reference) {
  const value = String(reference || '');
  if (/^(?:\/|[a-z][a-z0-9+.-]*:)/i.test(value) || /[?#\\]/.test(value)) throw Error('Invalid Notebook-relative MIDI source.');
  const path = resolveNotebookReference({ sourcePath, reference: value });
  if (!path || !/\.midi?$/i.test(path)) throw Error('Choose a MIDI file inside the Notebook.');
  return path;
}

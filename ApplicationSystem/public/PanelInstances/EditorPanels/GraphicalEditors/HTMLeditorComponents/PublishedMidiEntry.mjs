// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/PublishedMidiEntry.mjs
// This file starts the shared MIDI score runtime in an independently served Notebook using its bundled module location as the Notebook boundary.
import { installHtmlMidiScores } from './HtmlMidiScores.mjs';

const notebookRoot = new URL('../', import.meta.url);
const page = new URL(document.URL);
if (page.origin === notebookRoot.origin && page.pathname.startsWith(notebookRoot.pathname)) {
  const sourcePath = decodeURIComponent(page.pathname.slice(notebookRoot.pathname.length));
  const assetUrl = path => new URL(path.split('/').map(encodeURIComponent).join('/'), notebookRoot).href;
  const start = () => {
    if (document.__nvPublishedMidiCleanup) return;
    document.__nvPublishedMidiCleanup = installHtmlMidiScores(document.body, { sourcePath, assetUrl });
  };
  addEventListener('pagehide', () => { document.__nvPublishedMidiCleanup?.(); document.__nvPublishedMidiCleanup = null; });
  addEventListener('pageshow', event => { if (event.persisted) start(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
}

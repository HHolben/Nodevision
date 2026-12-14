// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/HtmlViewerZoom.mjs
// HTML Viewer exposes a camera over unchanged layout; semantic representation is pending. Other HTML-producing frames retain their existing reading mode.
import { installDocumentFrameZoom } from '../../../panels/documentFrameZoom.mjs';
export function installHtmlViewerZoom(owner, iframe, { htmlViewer = false } = {}) {
  if (!htmlViewer && !iframe.contentDocument?.body) return () => {};
  return installDocumentFrameZoom(owner, iframe, htmlViewer ? { reflow: false, cameraPan: true, inputProfile: 'html-viewer' } : {});
}

// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/ViewHTML.mjs
// This file defines browser-side View HTML logic for the Nodevision UI. It renders interface components and handles user interactions.
import { updateToolbarState } from "/panels/createToolbar.mjs";
import { restrictDocumentFrame, restrictInspectableSvgFrame } from './UntrustedDocumentFrame.mjs';
import { normalizeNotebookFilesystemPath, toNotebookAssetUrl } from '../../../utils/notebookPath.mjs';
import { prepareHtmlViewerImages } from './HtmlViewerImageResources.mjs';
import { mountHtmlViewerScores } from './HtmlViewerScoreHost.mjs';
import { mountExecutableLinkConfirmation } from './HtmlViewerNavigationBridge.mjs';

export const wantsIframe = true;

import { installHtmlFrameZoom } from './HtmlFrameZoom.mjs';

export async function renderFile(path, viewPanel, iframe, serverBase, options = {}) {
  const ownsContext=()=>!options.background||window.activeCell?.contains(viewPanel)&&!viewPanel.closest('[hidden],[aria-hidden="true"]');
  viewPanel._dispose?.();
  restrictDocumentFrame(iframe);
  let releaseZoom = () => {};
  let disposed = false, prepared, previewId, renewalTimer, previewLoaded = false, releaseScores = () => {}, releaseNavigation = () => {};
  const controller = new AbortController();
  const releasePreview = id => { if (id) fetch(`/api/html-image-previews/${encodeURIComponent(id)}`, { method: 'DELETE', credentials: 'same-origin', keepalive: true }).catch(() => {}); };
  const frameLoaded = () => {
    if (!previewId) return;
    if (!previewLoaded) { previewLoaded = true; return; }
    clearInterval(renewalTimer); releaseScores(); releaseScores = () => {}; releaseNavigation(); releaseNavigation = () => {}; prepared?.dispose(); prepared = null; releasePreview(previewId); previewId = null;
  };
  iframe.addEventListener('load', frameLoaded);
  viewPanel._dispose = () => { if (disposed) return; disposed = true; clearInterval(renewalTimer); controller.abort(); releaseScores(); releaseNavigation(); prepared?.dispose(); releasePreview(previewId); iframe.removeEventListener('load', frameLoaded); releaseZoom(); iframe.onerror = null; };

  // Ensure the iframe is attached *inside* the panel
  if (!viewPanel.contains(iframe)) {
    viewPanel.innerHTML = ""; // clear previous content
    viewPanel.appendChild(iframe);
  }

  iframe.style.width = "100%";
  iframe.style.height = "100%";
  iframe.style.border = "none";
  iframe.style.display = "block";
  releaseZoom = installHtmlFrameZoom(viewPanel, iframe, { htmlViewer: true });

  // Reset previous layer context when switching files
  if(ownsContext())window.HTMLViewLayersContext = null;
  window.NodevisionState = window.NodevisionState || {};
  const selectedPath = options.selectionPath || path;
  const selectedIsDirectory = Boolean(options.selectionIsDirectory);
  if(ownsContext()){
  window.NodevisionState.currentMode = "HTMLviewing";
  window.NodevisionState.selectedFile = selectedPath;
  window.NodevisionState.selectedFileIsDirectory = selectedIsDirectory;
  window.NodevisionState.activeFileViewPath = path;
  window.currentActiveFilePath = path;
  window.filePath = path;
  updateToolbarState({ currentMode: "HTMLviewing", selectedFile: selectedPath, activeFileViewPath: path });
  }

  // Set up error and load handlers
  iframe.onerror = () => {
    iframe.srcdoc = '<p style="color:red;">Error loading document.</p>';
  };

  try {
    const documentUrl = toNotebookAssetUrl(normalizeNotebookFilesystemPath(path), { base: serverBase || '/Notebook' });
    let content = options?.liveContent?.content;
    if (typeof content !== 'string') {
      const response = await fetch(documentUrl,
        { cache: 'no-cache', credentials: 'same-origin', signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const policy = response.headers?.get('content-security-policy');
      // The preview endpoint enforces exactly this policy; any additional policy
      // must still fail closed because rewriting cannot preserve it safely.
      if (policy && policy.trim() !== 'sandbox allow-scripts') throw new Error('The document response has a CSP that cannot be preserved in this preview.');
      content = await response.text();
    }
    if (disposed) return;
    prepared = await prepareHtmlViewerImages(content, path, { signal:controller.signal });
    if (disposed) { prepared.dispose(); return; }
    if (!prepared.passive && !prepared.imageRewritten && typeof options?.liveContent?.content !== 'string') {
      prepared.dispose(); prepared = null;
      iframe.removeAttribute('srcdoc'); iframe.src = documentUrl;
      return;
    }
    const response = await fetch('/api/html-image-previews', { method: 'POST', credentials: 'same-origin', signal: controller.signal,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: normalizeNotebookFilesystemPath(path), html: prepared.html, passive: prepared.passive }) });
    if (!response.ok) throw new Error(`HTML preview authorization failed (HTTP ${response.status}).`);
    const result = await response.json();
    if (typeof result.id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(result.id)) throw new Error('Invalid HTML preview response.');
    previewId = result.id;
    if (disposed) { releasePreview(previewId); return; }
    if (prepared.passive) { restrictInspectableSvgFrame(iframe); iframe.__nvPassiveHtml = true; }
    else releaseNavigation = mountExecutableLinkConfirmation(viewPanel, iframe, path);
    renewalTimer = setInterval(() => {
      fetch(`/api/html-image-previews/${encodeURIComponent(previewId)}/renew`, { method: 'POST', credentials: 'same-origin', signal: controller.signal }).catch(() => {});
    }, 15 * 60 * 1000);
    renewalTimer?.unref?.();
    releaseScores = mountHtmlViewerScores(viewPanel, iframe, path, prepared.scores || [], { inspectable: prepared.passive });
    iframe.removeAttribute('srcdoc');
    const pending = options.pendingAnchor;
    const hash = pending?.path === path && pending.hash ? `#${encodeURIComponent(pending.hash)}` : '';
    iframe.src = `${documentUrl}?__nv_html_preview=${encodeURIComponent(previewId)}${hash}`;
  } catch (error) {
    releaseScores(); releaseScores = () => {}; releaseNavigation(); releaseNavigation = () => {}; prepared?.dispose(); prepared = null; releasePreview(previewId); previewId = null;
    if (!disposed) { console.error('HTML viewer could not load document images:', error); iframe.srcdoc = '<p style="color:red;">Error loading document.</p>'; }
  }
}

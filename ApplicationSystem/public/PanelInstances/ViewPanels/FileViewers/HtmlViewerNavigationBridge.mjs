// Executable documents may request only a confirmed Notebook navigation; messages are untrusted.
import { resolveViewerHref } from '../FileViewParts/ResolveViewerHref.mjs';
import { navigateFileViewLink } from '../FileViewParts/SelectLinkedPathInFileView.mjs';
import { authorizeLinkedNotebookFile } from '../FileViewParts/NotebookFileExists.mjs';

export function mountExecutableLinkConfirmation(panel, frame, sourcePath) {
  let disposed = false, dialog = null, lastRequest = 0;
  const isCurrent = () => !disposed && panel.isConnected && frame.isConnected && panel.contains(frame) &&
    (panel.dataset.nvFileViewRenderedPath || panel.dataset.currentFilePath) === sourcePath &&
    (!window.__nvPanelTabContentIsActive || window.__nvPanelTabContentIsActive(panel));
  function dismiss() { if (!dialog) return; dialog.close(); dialog.remove(); dialog = null; }
  async function receive(event) {
    if (!isCurrent() || event.source !== frame.contentWindow || event.origin !== 'null' ||
        event.data?.kind !== 'nodevision-viewer-link-request' || typeof event.data.href !== 'string' ||
        event.data.href.length > 4096 || dialog || Date.now() - lastRequest < 1500 ||
        document.activeElement !== frame || !navigator.userActivation?.isActive) return;
    lastRequest = Date.now();
    const link = resolveViewerHref(event.data.href, sourcePath, window.location.origin);
    if (!link || link.isSameDocumentAnchor) return;
    const probe = link.isDirectory ? `${link.path}/index.html` : link.path;
    if (!await authorizeLinkedNotebookFile(probe) || !isCurrent() || dialog) return;
    dialog = document.createElement('dialog');
    dialog.dataset.nvViewerLinkConfirmation = 'true';
    const text = document.createElement('p'); text.textContent = `Open Notebook file “${link.path}”?`;
    const cancel = document.createElement('button'); cancel.type = 'button'; cancel.textContent = 'Cancel';
    const open = document.createElement('button'); open.type = 'button'; open.textContent = 'Open';
    cancel.addEventListener('click', dismiss);
    open.addEventListener('click', event => {
      if (!event.isTrusted) return;
      dismiss();
      if (isCurrent()) navigateFileViewLink(link, { isCurrent });
    });
    dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
    dialog.append(text, cancel, open); document.body.append(dialog); dialog.showModal(); cancel.focus();
  }
  window.addEventListener('message', receive);
  return () => { if (disposed) return; disposed = true; window.removeEventListener('message', receive); dismiss(); };
}

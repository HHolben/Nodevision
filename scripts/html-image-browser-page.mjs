// Nodevision/scripts/html-image-browser-page.mjs
// Drive the production viewer and isolated-editor UI against a disposable test Notebook.

import { renderFile } from '/PanelInstances/ViewPanels/FileViewers/ViewHTML.mjs';
import { mountBasicHtmlFrameEditor } from '/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlBasicFrameEditor.mjs';
import { renderEditor } from '/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditor.mjs';

const path = 'notes/deep/page.html', view = document.querySelector('#viewer'), host = document.querySelector('#editor');
window.__nvImageAcceptance = { phase: 'starting' };
const svgProbe = event => { if (event.data?.kind === 'svg-executed') window.__nvSvgExecuted = true; };
window.addEventListener('message', svgProbe);
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(predicate, message, limit = 15000) {
  const end = Date.now() + limit;
  while (Date.now() < end) { const result = predicate(); if (result) return result; await delay(50); }
  throw new Error(message);
}
function button(label) { return [...host.querySelectorAll('button')].find(node => node.textContent === label); }
async function imagesReady(root) {
  const images = [...root.querySelectorAll('img')];
  await until(() => images.every(image => image.complete), 'Image loading timed out.');
  assert(images.every(image => image.naturalWidth > 0 && image.naturalHeight > 0 && image.getBoundingClientRect().width > 0 && image.getBoundingClientRect().height > 0), 'An editor image did not visibly load.');
  return images;
}
function nextViewerReport(frame) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { window.removeEventListener('message', listener); reject(new Error('Viewer load report timed out.')); }, 15000);
    const listener = event => {
      if (event.source !== frame.contentWindow) return;
      if (event.data?.kind === 'svg-executed') window.__nvSvgExecuted = true;
      if (event.data?.kind !== 'viewer-images') return;
      clearTimeout(timer); window.removeEventListener('message', listener); resolve(event.data);
    };
    window.addEventListener('message', listener);
  });
}
async function openViewer() {
  const frame = document.createElement('iframe'); view.replaceChildren(frame);
  const report = nextViewerReport(frame);
  await renderFile(path, view, frame, '/Notebook', { background: true });
  const result = await report;
  assert(result.url.includes('/Notebook/notes/deep/page.html'), 'Viewer lost the document URL.');
  assert(result.parentAccess === 'denied' && !document.body.dataset.untrusted, 'Viewer content reached the application document.');
  assert(result.images.length >= 9 && result.images.every(image => image.width > 0 && image.height > 0 && image.visible && !image.failed), `A viewer image failed to render: ${JSON.stringify(result.images)}.`);
  result.url = result.url.split('?')[0];
  return result;
}

try {
  window.__nvImageAcceptance.phase = 'viewer';
  const initialViewer = await openViewer();
  assert(initialViewer.images.every(image => image.loaded === 'yes'), 'A viewer image did not fire its load handler.');
  const directPreview = document.createElement('iframe'); document.body.append(directPreview);
  const directReport = nextViewerReport(directPreview); directPreview.src = view.querySelector('iframe').src;
  const direct = await directReport;
  assert(direct.parentAccess === 'denied' && !document.body.dataset.untrusted, 'Direct preview navigation escaped the response sandbox.');
  directPreview.remove();
  view._dispose();
  window.__nvImageAcceptance.phase = 'legacy-editor';
  const releaseLegacy = await renderEditor(path, host);
  const legacyRoot = host.querySelector('#wysiwyg');
  assert(legacyRoot, 'The production HTML editor did not open.');
  const legacyImages = await imagesReady(legacyRoot);
  assert(legacyImages.length === 9, 'The production HTML editor lost an image.');
  assert(legacyRoot.querySelector('#responsive').getAttribute('srcset').includes('/Notebook/notes/deep/nested/'), 'The production HTML editor did not resolve responsive images.');
  const legacyContext = host.__nvHtmlEditorContext, legacySource = legacyContext.getHTML();
  assert(legacySource.includes('src="same.png"') && legacySource.includes('srcset="nested/test.png 1x, nested/test.webp 2x"'), 'The production editor rewrote authored image references.');
  await legacyContext.save(path);
  const legacyDisk = await fetch('/Notebook/notes/deep/page.html', { cache: 'no-store' }).then(response => response.text());
  assert(legacyDisk === legacySource, 'The production editor did not preserve its image references on save.');
  releaseLegacy?.();
  window.__nvImageAcceptance.phase = 'editor';
  let editor = mountBasicHtmlFrameEditor(path, host); await editor.ready;
  let context = host.__nvHtmlEditorContext, root = context.getEditorElement();
  const initialImages = await imagesReady(root);
  assert(initialImages.length === 9, 'The editor did not project all image elements.');
  host.scrollIntoView({ block: 'start' }); await delay(100);
  window.__nvImageAcceptance.phase = 'editor-visible';
  await until(() => window.__nvEditorCaptured, 'Editor screenshot was not captured.');
  let image = root.querySelector('#same');
  assert(context.selection.selectElement(image), 'The image could not be selected.');
  await context.setImageAttribute(image, 'src', 'nested/test.webp?edit=1');
  assert(context.history.undo() && context.getHTML().includes('src="same.png"'), 'Image source undo failed.');
  assert(context.history.redo() && context.getHTML().includes('src="nested/test.webp?edit=1"'), 'Image source redo failed.');
  context.setAttribute(image, 'alt', 'Edited image'); context.setAttribute(image, 'width', '48');
  assert(context.history.undo(), 'Width undo failed.'); assert(context.history.redo(), 'Width redo failed.');
  assert(context.selection.selectElement(image), 'The edited image could not be selected.');
  button('Insert image').click();
  image = context.selection.getElement();
  assert(image?.localName === 'img' && !image.getAttribute('id'), 'The insert-image control did not select the new image.');
  await context.setImageAttribute(image, 'src', '../shared/é%20image.svg#part');
  context.setAttribute(image, 'alt', 'Inserted image'); context.setAttribute(image, 'height', '24');
  const layersHost = document.createElement('div'); document.body.append(layersHost);
  const releaseLayers = window.HTMLLayersContext.attachHost(layersHost);
  const remove = [...layersHost.querySelectorAll('button')].find(node => node.textContent === 'Delete selected layer');
  assert(remove, 'The image deletion control is unavailable.'); remove.click();
  assert(!context.getHTML().includes('Inserted image'), 'Image deletion failed.');
  assert(context.history.undo(), 'Image deletion undo failed.');
  assert(context.getHTML().includes('Inserted image'), 'Undo did not restore the image.');
  assert(context.history.redo(), 'Image deletion redo failed.'); assert(context.history.undo(), 'Image restoration failed.');
  releaseLayers?.(); layersHost.remove();
  button('Discard uncommitted frame changes and rebuild').click();
  root = context.getEditorElement(); await imagesReady(root);
  const oldFrame = host.querySelector('iframe'); oldFrame.srcdoc = '<!doctype html><p>replacement probe</p>';
  const replace = button('Replace unavailable frame');
  await until(() => !replace.hidden, 'Frame invalidation was not reported.'); replace.click();
  await until(() => replace.hidden && host.querySelector('iframe') !== oldFrame, 'Frame replacement failed.');
  root = context.getEditorElement(); await imagesReady(root);
  const savedBefore = context.getHTML(); await context.save(path);
  const disk = await fetch('/Notebook/notes/deep/page.html', { cache: 'no-store' }).then(response => response.text());
  assert(disk === savedBefore && disk.includes('src="nested/test.webp?edit=1"') && disk.includes('src="../shared/é%20image.svg#part"'), 'Saved canonical image references changed.');
  assert(disk.includes('alt="Edited image"') && disk.includes('width="48"') && disk.includes('height="24"'), 'Saved image properties changed.');
  assert(disk.includes('srcset="nested/test.png 1x, nested/test.webp 2x"') && !disk.includes('/api/html-image-content/'), 'Presentation URLs leaked into saved HTML.');
  editor.dispose();
  editor = mountBasicHtmlFrameEditor(path, host); await editor.ready;
  context = host.__nvHtmlEditorContext; root = context.getEditorElement();
  const reopened = await imagesReady(root);
  assert(reopened.length === 10 && context.getHTML() === disk, 'Save and reopen lost image state.');
  const disposedImageUrl = root.querySelector('#same').currentSrc;
  editor.dispose();
  await delay(300);
  const revoked = await new Promise(resolve => {
    const probe = new Image(), url = new URL(disposedImageUrl); url.searchParams.set('disposed-probe', '1');
    probe.onload = () => resolve(false); probe.onerror = () => resolve(true); probe.src = url.href;
  });
  assert(revoked, 'Disposing the editor did not revoke its image capabilities.');
  window.__nvImageAcceptance.phase = 'viewer-reopen';
  const finalViewer = await openViewer();
  assert(finalViewer.images.length === 10, 'Viewer reopening lost the inserted image.');
  await delay(300);
  assert(!window.__nvSvgExecuted, 'SVG content executed.');
  window.__nvImageCleanup = () => { window.removeEventListener('message', svgProbe); view._dispose(); };
  window.scrollTo(0, 0);
  await delay(100);
  window.__nvImageAcceptance = { done: true, initialViewer, legacyImages: legacyImages.length, editorImages: initialImages.length, reopenedImages: reopened.length, finalViewer, svgExecuted: Boolean(window.__nvSvgExecuted) };
} catch (error) { window.__nvImageAcceptance = { done: true, error: error.stack || String(error), editorStatus: host.querySelector('[role="status"]')?.textContent || '' }; }

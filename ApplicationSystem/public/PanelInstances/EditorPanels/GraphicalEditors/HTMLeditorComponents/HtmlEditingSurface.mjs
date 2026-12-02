// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlEditingSurface.mjs
// This module owns a script-disabled editing frame and invalidates access after navigation or disposal.

export function createHtmlEditingSurface(host, { onInvalidated = () => {}, lazy = false } = {}) {
  let frame = null;
  let doc = null, root = null, head = null, hidden = null, disposed = false, invalid = false;
  let resolveReady, rejectReady;
  const subscriptions = new Set();
  let ready;
  function prepareReady() {
    ready = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
    ready.catch(() => {});
  }
  prepareReady();
  function assertCurrent() {
    if (disposed || invalid || !doc || !frame.isConnected || frame.getAttribute('sandbox') !== 'allow-same-origin' || frame.contentDocument !== doc) {
      throw new Error('The HTML editing frame is unavailable or has navigated.');
    }
  }
  function removeSubscriptions() {
    for (const release of [...subscriptions]) release();
  }
  function invalidate() {
    if (disposed || invalid) return;
    invalid = true; removeSubscriptions();
    if (!doc) rejectReady(new Error('The HTML editing frame could not be initialized.'));
    onInvalidated();
  }
  function loaded() {
    if (disposed || invalid) return;
    if (doc) { invalidate(); return; }
    try {
      doc = frame.contentDocument;
      if (!doc?.body || frame.getAttribute('sandbox') !== 'allow-same-origin') throw new Error('Editing frame is inaccessible.');
      head = doc.createElement('div');
      root = doc.createElement('div');
      hidden = doc.createElement('div');
      root.id = 'wysiwyg'; root.contentEditable = 'true';
      root.style.cssText = 'min-height:100vh;padding:12px;overflow-wrap:anywhere;box-sizing:border-box';
      doc.body.style.cssText = 'margin:0;min-height:100vh';
      doc.body.replaceChildren(head, root);
      resolveReady();
    } catch (error) { invalid = true; rejectReady(error); }
  }
  function start() {
    if (disposed || invalid) throw new Error('The HTML editing frame is unavailable.');
    if (frame) return;
    frame = host.ownerDocument.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-same-origin');
    frame.setAttribute('title', 'Isolated HTML editing surface');
    frame.setAttribute('allow', "camera 'none'; microphone 'none'; speaker-selection 'none'; midi 'none'");
    frame.style.cssText = 'width:100%;height:100%;min-height:200px;border:1px solid #aaa;background:white';
    frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; base-uri 'self'; form-action 'none'"></head><body></body></html>`;
    frame.addEventListener('load', loaded);
    host.appendChild(frame);
  }
  if (!lazy) start();
  function replace() {
    if (disposed) throw new Error('The HTML editing frame is disposed.');
    if (!doc && !invalid) rejectReady(new Error('The HTML editing frame was replaced before initialization.'));
    removeSubscriptions(); frame?.removeEventListener('load', loaded); frame?.remove();
    frame = doc = root = head = hidden = null; invalid = false;
    prepareReady(); start(); return ready;
  }
  function listen(target, type, listener, options) {
    assertCurrent();
    target.addEventListener(type, listener, options);
    const release = () => { target.removeEventListener(type, listener, options); subscriptions.delete(release); };
    subscriptions.add(release);
    return release;
  }
  return Object.freeze({
    get frame() { return frame; }, get ready() { return ready; }, start, replace, assertCurrent,
    document() { assertCurrent(); return doc; },
    root() { assertCurrent(); return root; },
    head() { assertCurrent(); return head; },
    hidden() { assertCurrent(); return hidden; },
    setBase(documentUrl) {
      assertCurrent();
      const base = doc.createElement('base');
      base.href = new URL('.', new URL(documentUrl, host.ownerDocument.location.href)).href;
      doc.head.appendChild(base);
    },
    selection() { assertCurrent(); return doc.defaultView.getSelection(); },
    focus() { assertCurrent(); root.focus(); },
    toParentPoint(x, y) { assertCurrent(); const rect = frame.getBoundingClientRect(); return { x: rect.left + frame.clientLeft + x, y: rect.top + frame.clientTop + y }; },
    listen,
    dispose() {
      if (disposed) return;
      if (!doc && !invalid) rejectReady(new Error('The HTML editing frame was disposed before initialization.'));
      disposed = true; removeSubscriptions(); frame?.removeEventListener('load', loaded); frame?.remove();
      doc = root = head = hidden = null;
    }
  });
}

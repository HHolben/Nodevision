// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlEditorSelection.mjs
// This module owns an HTML editor's element selection and caret bookmarks independently of application focus, with explicit restoration after a body snapshot is replaced.

export function createHtmlEditorSelection(root) {
  const doc = root.ownerDocument;
  const listeners = new Set();
  let element = null;
  let range = null;
  let endpoints = null;
  let backward = false;
  let disposed = false, pathRevision = 0;
  const pathCache = new WeakMap();
  const owns = node => !disposed && Boolean(node && root.contains(node));
  const notify = () => listeners.forEach(listener => listener());

  // Paths are used only for an explicit snapshot restoration, never for stale live targets.
  function path(node) {
    const original = node, cached = pathCache.get(node);
    if (root.__nvProgrammaticHistory?.owned && cached?.revision === pathRevision) return cached.path;
    const result = [];
    while (node && node !== root) {
      let index = 0;
      for (let sibling = node.previousSibling; sibling; sibling = sibling.previousSibling) index++;
      result.unshift(index);
      node = node.parentNode;
    }
    pathCache.set(original, { revision: pathRevision, path: result });
    return result;
  }
  const resolve = indices => indices?.reduce((node, index) => node?.childNodes[index], root);
  const validRange = () => range && endpoints && owns(endpoints[0]) && owns(endpoints[1])
    && range.startContainer === endpoints[0] && range.endContainer === endpoints[1];

  function selectElement(next) {
    if (next !== null && (!owns(next) || next.nodeType !== 1)) return false;
    if (element === next) return true;
    element = next;
    notify();
    return true;
  }
  function capture({ preserveInvalidated = false } = {}) {
    if (disposed) return false;
    // An automatically relocated native range must not replace detached endpoints.
    if (preserveInvalidated && endpoints && !validRange()) return false;
    const native = doc.defaultView.getSelection();
    const next = native?.rangeCount ? native.getRangeAt(0) : null;
    if (!next || !owns(next.startContainer) || !owns(next.endContainer)) return false;
    const nextBackward = !next.collapsed && native.anchorNode === next.endContainer && native.anchorOffset === next.endOffset;
    const changed = !range || range.startContainer !== next.startContainer || range.endContainer !== next.endContainer ||
      range.startOffset !== next.startOffset || range.endOffset !== next.endOffset || backward !== nextBackward;
    const previousElement = element;
    backward = nextBackward;
    range = next.cloneRange();
    endpoints = [next.startContainer, next.endContainer];
    selectElement(next.startContainer.nodeType === 1 ? next.startContainer : next.startContainer.parentElement);
    if (changed && previousElement === element) notify();
    return true;
  }
  function bookmark() {
    return {
      owner: root,
      element: owns(element) ? path(element) : null,
      range: validRange() ? {
        start: path(range.startContainer), startOffset: range.startOffset,
        end: path(range.endContainer), endOffset: range.endOffset, backward,
      } : null,
    };
  }
  function restore(saved = null, { focus = true } = {}) {
    if (disposed || (saved && saved.owner !== root)) return false;
    if (saved) {
      element = saved.element ? resolve(saved.element) : null;
      range = null;
      endpoints = null;
      backward = Boolean(saved.range?.backward);
      if (saved.range) {
        const start = resolve(saved.range.start), end = resolve(saved.range.end);
        if (owns(start) && owns(end)) {
          try {
            range = doc.createRange();
            range.setStart(start, saved.range.startOffset);
            range.setEnd(end, saved.range.endOffset);
            endpoints = [start, end];
          } catch { range = null; }
        }
      }
      notify();
    }
    if (!validRange()) return false;
    if (!focus) return true;
    root.focus();
    const native = doc.defaultView.getSelection();
    native.removeAllRanges();
    if (backward && typeof native.setBaseAndExtent === 'function') {
      native.setBaseAndExtent(range.endContainer, range.endOffset, range.startContainer, range.startOffset);
    } else {
      native.addRange(range.cloneRange());
    }
    return true;
  }

  // A toolbar taking focus does not clear the owning editor's last valid selection.
  const captureSelectionChange = () => capture({ preserveInvalidated: true });
  const captureUserInput = () => capture();
  const captureNativeEdit = event => { if (event.isTrusted) capture(); };
  doc.addEventListener('selectionchange', captureSelectionChange);
  root.addEventListener('mouseup', captureUserInput);
  root.addEventListener('keyup', captureUserInput);
  root.addEventListener('input', captureNativeEdit);
  return {
    capture, selectElement, bookmark, restore,
    invalidatePaths() { pathRevision++; },
    getElement: () => owns(element) ? element : null,
    getRange: () => validRange() ? range.cloneRange() : null,
    clear() { pathRevision++; element = range = endpoints = null; backward = false; notify(); },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    dispose() {
      disposed = true;
      doc.removeEventListener('selectionchange', captureSelectionChange);
      root.removeEventListener('mouseup', captureUserInput);
      root.removeEventListener('keyup', captureUserInput);
      root.removeEventListener('input', captureNativeEdit);
      element = range = endpoints = null;
      listeners.clear();
    },
  };
}

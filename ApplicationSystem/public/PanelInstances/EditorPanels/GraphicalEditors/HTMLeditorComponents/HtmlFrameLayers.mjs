// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameLayers.mjs
// This module exposes the existing HTML Layers view as a read-only, lifecycle-bound frame provider.

import { createHtmlLayersContext } from '/PanelInstances/Common/Layers/htmlLayersContext.mjs';

export function createHtmlFrameLayers(root, selection, assertCurrent,
  { reorder = null, remove = null, duplicate = null, insert = null, move = null, onError = () => {} } = {}) {
  const marker = Symbol('read-only frame layers');
  const shared = createHtmlLayersContext(root, { title: remove ? 'HTML Layers (limited editing)' : reorder ? 'HTML Layers (sibling reorder)' : 'HTML Layers (read only)', readOnly: true,
    onReveal(element) { try { assertCurrent(); selection.selectElement(element); } catch (error) { onError(error); } } });
  root.__nvFrameReadOnlyLayers = marker;
  const hosts = new Map();
  let disposed = false;
  function detach(host) {
    const cleanup = hosts.get(host);
    if (!cleanup) return;
    hosts.delete(host); cleanup();
  }
  return Object.freeze({ title: shared.title,
    attachHost(host) {
      if (!host) return null;
      if (disposed) { host.textContent = 'The HTML editing frame is unavailable.'; return null; }
      try { assertCurrent(); } catch { host.textContent = 'The HTML editing frame is unavailable.'; return null; }
      detach(host);
      const cleanup = shared.attachHost(host);
      if (typeof cleanup !== 'function') return null;
      let controls = null;
      if (reorder) {
        controls = host.ownerDocument.createElement('div');
        for (const direction of ['up', 'down']) {
          const button = host.ownerDocument.createElement('button');
          button.type = 'button'; button.textContent = `Move selected layer ${direction}`;
          button.addEventListener('click', () => {
            try {
              assertCurrent();
              const element = selection.getElement(), sibling = direction === 'up' ? element?.previousElementSibling : element?.nextElementSibling;
              if (!sibling) throw new Error('Select a layer with a sibling in that direction.');
              reorder(element, direction === 'up' ? sibling : sibling.nextSibling);
            } catch (error) { onError(error); }
          });
          controls.append(button);
        }
        const actions = [
          ['Add child div', insert && (element => insert(element, 'element', 'div'))],
          ['Add child image', insert && (element => insert(element, 'element', 'img'))],
          ['Insert div before layer', insert && (element => insert(element.parentNode, 'element', 'div', element))],
          ['Insert div after layer', insert && (element => insert(element.parentNode, 'element', 'div', element.nextSibling))],
          ['Duplicate selected layer', duplicate],
          ['Delete selected layer', remove],
          ['Move into previous sibling', move && (element => {
            if (!element.previousElementSibling) throw new Error('The selected layer has no previous sibling.');
            move(element, element.previousElementSibling);
          })],
          ['Move after parent', move && (element => {
            const parent = element.parentNode;
            if (!parent || parent === root || !parent.parentNode) throw new Error('The selected layer has no movable parent.');
            move(element, parent.parentNode, parent.nextSibling);
          })]
        ];
        for (const [label, action] of actions) {
          if (!action) continue;
          const button = host.ownerDocument.createElement('button');
          button.type = 'button'; button.textContent = label;
          button.addEventListener('click', () => {
            try {
              assertCurrent();
              const element = selection.getElement();
              if (!element) throw new Error('Select a layer first.');
              action(element);
            } catch (error) { onError(error); }
          });
          controls.append(button);
        }
        host.append(controls);
      }
      hosts.set(host, () => { controls?.remove(); cleanup(); });
      return () => detach(host);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const host of [...hosts.keys()]) { detach(host); host.textContent = 'The HTML editing frame is unavailable.'; }
      if (root.__nvFrameReadOnlyLayers === marker) delete root.__nvFrameReadOnlyLayers;
    }
  });
}

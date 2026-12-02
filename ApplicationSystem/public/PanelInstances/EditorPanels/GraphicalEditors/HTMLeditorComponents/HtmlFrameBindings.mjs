// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameBindings.mjs
// This module binds a canonical projection and its input observers to the current editing frame.

import { installHtmlFrameNativeInput } from './HtmlFrameNativeInput.mjs';
import { installHtmlFramePaste } from './HtmlFramePaste.mjs';

export function createHtmlFrameBindings({ surface, makeSource, prepared, content, resources, setSource, readProjection, Observer, observeUnexpected, html, bookmark, nativeCommit, reject, unsupported, setText }) {
  let source, observer, native, active = true;
  try {
    source = makeSource({ head: surface.head(), body: surface.root(), hidden: surface.hidden(), canonical: true, resources });
    setSource(source); source.load(content, prepared);
    const projection = readProjection();
    const Constructor = Observer || surface.root().ownerDocument?.defaultView?.MutationObserver;
    if (Constructor) {
      observer = new Constructor(records => { if (active) observeUnexpected(records); });
      const config = { subtree: true, childList: true, characterData: true, characterDataOldValue: true, attributes: true, attributeOldValue: true };
      observer.observe(surface.root(), config); observer.observe(surface.head(), config); observer.observe(surface.hidden(), config);
    }
    native = installHtmlFrameNativeInput({ surface, observer, beforeEdit: () => { html(); return bookmark(); }, commit: nativeCommit, reject, unsupported });
    installHtmlFramePaste({ surface, commit: setText, reject, unsupported });
    return { source, observer, native, projection, dispose() { active = false; observer?.disconnect(); native?.clear(); } };
  } catch (error) {
    active = false; observer?.disconnect(); native?.clear(); source?.dispose(); throw error;
  }
}

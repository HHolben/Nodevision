// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameReadProjection.mjs
// This module reads the current projection fingerprint while retaining the legacy test and source adapter contract.

export function createHtmlFrameReadProjection({ current, surface, source, cloneBody, validate }) {
  return () => {
    current();
    const active = source();
    if (!active) throw new Error('No HTML document is open.');
    if (active.snapshot) return active.snapshot();
    const value = active.serialize(cloneBody(surface.root()));
    validate(value);
    return value;
  };
}

// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameImageControl.mjs
// Insert an image adjacent to the selected frame element or at the document root.

export function insertHtmlFrameImage(surface, selection, model) {
  const root = surface.root(), selected = selection?.getElement?.();
  const parent = selected && selected !== root && root.contains(selected) ? selected.parentNode : root;
  return model.insert(parent, 'element', 'img', selected && selected !== root && parent === selected.parentNode ? selected.nextSibling : null);
}

export function createHtmlFrameImageControl(surface, getSelection, model, status) {
  return () => {
    try {
      insertHtmlFrameImage(surface, getSelection(), model);
      status.textContent = 'Image inserted. Set its source and alternative text in HTML Properties.';
    } catch (error) { status.textContent = `Image insertion failed: ${error.message}`; }
  };
}

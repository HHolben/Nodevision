// Shared DOM construction for ordinary and embedded HTML list commands.
export function createHtmlList(document, tag, lines = ['List item']) {
  if (!['ol','ul'].includes(tag)) throw Error('Unsupported list type.');
  const list = document.createElement(tag);
  for (const text of lines) { const item = document.createElement('li'); item.textContent = text; list.appendChild(item); }
  return list;
}

export function insertEmbeddedHtmlList(tag) {
  if (window.NodevisionState?.currentMode !== 'IoTFirmwareEditing') return false;
  const owner = window.NodevisionIoTContext;
  const root = owner?.canInsert && owner.isActive?.() ? owner.getHtmlEditorRoot?.() : null;
  if (root?.__nvEmbeddedHtmlAdapter) root.__nvEmbeddedHtmlAdapter.insertElement(createHtmlList(root.ownerDocument, tag), 'List');
  return true;
}

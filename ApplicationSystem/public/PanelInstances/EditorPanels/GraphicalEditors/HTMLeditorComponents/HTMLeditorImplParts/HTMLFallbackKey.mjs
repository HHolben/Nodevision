// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HTMLeditorImplParts/HTMLFallbackKey.mjs
// Resolve only the modifiers understood by the HTML fallback commands.
export function htmlFallbackKey(event) {
  if (event.defaultPrevented || event.altKey || event.metaKey || event.isComposing) return '';
  return (event.ctrlKey ? 'Control+' : '') + (event.shiftKey ? 'Shift+' : '') + event.key.toLowerCase();
}

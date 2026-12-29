// Nodevision/ApplicationSystem/public/PanelInstances/Common/HtmlProperties/FrameProperties.mjs
// This module renders isolated editor properties from canonical data without interpreting authored values as markup.

export function renderFrameProperties(ui, context, element) {
  const info = context.inspect(element);
  const name = ui.property.value || 'title';
  const style = (context.styleProperties || ['font-weight', 'text-align']).includes(name);
  const value = name === 'label' && context.getLabel ? context.getLabel(element) : style ? element.style?.getPropertyValue(name) || '' : info.attributes.find(attribute => attribute.name === name)?.value ?? '';
  ui.identity.textContent = `${context.filePath} · ${info.localName}`;
  ui.effective.textContent = `Editing canonical ${name} ${style ? 'inline style' : 'attribute'}.`;
  ui.authored.textContent = `Authored ${name}: ${value || '(none or empty)'}`;
  ui.destinations([], true);
  ui.destination.value = 'inline';
  ui.value.value = value;
  const document = ui.sources.ownerDocument;
  ui.sources.replaceChildren(...info.attributes.map(attribute => {
    const row = document.createElement('li'); row.textContent = `${attribute.name} = ${attribute.value}`; return row;
  }));
  const capability = info.editable ? context.inspectProperty?.(element, name) : null;
  const editable = info.editable && capability?.editable !== false;
  ui.status.textContent = capability?.reason || (editable ? (style ? (context.styleProperties ? 'Enter a supported literal CSS value.' : 'Use normal or bold for font-weight; left, right, center or justify for text-align.') : 'Apply changes the canonical attribute; an empty value removes it.') :
    'This retained-content placeholder is inspectable but its properties are not editable.');
  return editable;
}

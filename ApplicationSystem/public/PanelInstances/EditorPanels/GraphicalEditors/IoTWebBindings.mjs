// Validate stable metadata-to-HTML relationships without running authored content.
import { createConfinedHtmlCanonical } from './HTMLeditorComponents/HtmlConfinedCanonical.mjs';
import { readIoTPage } from './IoTPageSource.mjs';
import { recognizeArduinoWebpages } from './ArduinoWebResources.mjs';

export function iotWebBindingDiagnostics(source, model) {
  const widgets = model.widgets.filter(item => ['button','display','numberInput','slider'].includes(item.type));
  if (!widgets.length && !source.includes('data-nv-iot-widget')) return [];
  const issues = [], matches = new Map(widgets.map(item => [item.id, []]));
  let pages;
  try {
    const legacy = readIoTPage(source), recognized = recognizeArduinoWebpages(source);
    pages = recognized.resources.filter(item => item.routes.length && !(legacy.present && item.name === 'nodevision_iot_page_main')).map(item => item.html);
    if (legacy.present) pages.unshift(legacy.html);
  } catch (error) { return [`Cannot inspect webpage bindings: ${error.message}`]; }
  for (const html of pages) {
    let parsed;
    try {
      parsed = createConfinedHtmlCanonical(html);
      const pending = [parsed.body];
      while (pending.length) {
        const node = pending.pop(), id = node.getAttribute?.('data-nv-iot-widget');
        if (id && matches.has(id)) matches.get(id).push({name:node.localName,type:node.getAttribute('type'),min:node.getAttribute('min'),max:node.getAttribute('max'),step:node.getAttribute('step')});
        else if (id) issues.push(`Webpage component ${id} has no matching firmware binding.`);
        pending.push(...(node.childNodes || []));
      }
    } catch (error) { issues.push(`Cannot inspect webpage bindings: ${error.message}`); }
    finally { parsed?.dispose(); }
  }
  for (const widget of widgets) {
    const nodes = matches.get(widget.id), numeric=['numberInput','slider'].includes(widget.type), expected = widget.type === 'button' ? 'button' : numeric?'input':'span';
    if (nodes.length !== 1 || nodes[0].name !== expected || (numeric && (nodes[0].type!==(widget.type==='slider'?'range':'number') || nodes[0].min!==String(widget.min) || nodes[0].max!==String(widget.max) || nodes[0].step!==String(widget.step)))) issues.push(`${widget.label}: the ${widget.type} element is missing, duplicated, has the wrong type or incompatible properties.`);
  }
  return issues;
}

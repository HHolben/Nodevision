// Validate stable metadata-to-HTML relationships without running authored content.
import { createConfinedHtmlCanonical } from './HTMLeditorComponents/HtmlConfinedCanonical.mjs';
import { readIoTPage } from './IoTPageSource.mjs';
import { recognizeArduinoWebpages } from './ArduinoWebResources.mjs';

export function iotWebBindingDiagnostics(source, model) {
  const widgets = model.widgets.filter(item => item.type === 'button' || item.type === 'display');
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
        if (id && matches.has(id)) matches.get(id).push(node.localName);
        else if (id) issues.push(`Webpage component ${id} has no matching firmware binding.`);
        pending.push(...(node.childNodes || []));
      }
    } catch (error) { issues.push(`Cannot inspect webpage bindings: ${error.message}`); }
    finally { parsed?.dispose(); }
  }
  for (const widget of widgets) {
    const nodes = matches.get(widget.id), expected = widget.type === 'button' ? 'button' : 'span';
    if (nodes.length !== 1 || nodes[0] !== expected) issues.push(`${widget.label}: the ${widget.type} element is missing, duplicated or has the wrong type.`);
  }
  return issues;
}

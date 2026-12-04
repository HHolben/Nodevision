// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/SVGeditorComponents/SvgActiveContentGuard.mjs
// Refuse known executable SVG constructs before the legacy editor imports a document into the application DOM.

const activeElements = new Set(['script', 'style', 'foreignobject', 'animate', 'animatecolor', 'animatemotion', 'animatetransform', 'set', 'discard']);
const htmlNamespace = 'http://www.w3.org/1999/xhtml';

export function assertNoSvgActiveContent(root) {
  const pending = [root];
  while (pending.length) {
    const node = pending.pop();
    if (node.nodeType !== 1) continue;
    if (node.namespaceURI === htmlNamespace || activeElements.has(String(node.localName || '').toLowerCase())) {
      throw new Error('This SVG contains active content that the graphical editor cannot safely open. Open the source or use File View; the original file was not changed.');
    }
    for (const attribute of node.attributes || []) {
      if (/^on/i.test(attribute.localName || attribute.name || '')) {
        throw new Error('This SVG contains event handlers that the graphical editor cannot safely open. Open the source or use File View; the original file was not changed.');
      }
      if ((attribute.localName || attribute.name || '').toLowerCase() === 'href' && /^javascript:/i.test(String(attribute.value || '').replace(/[\u0000-\u0020\u007f-\u009f]/g, ''))) {
        throw new Error('This SVG contains a script URL that the graphical editor cannot safely open. Open the source or use File View; the original file was not changed.');
      }
      if (String(node.localName || '').toLowerCase() === 'a' && (attribute.localName || attribute.name || '').toLowerCase() === 'href') {
        throw new Error('This SVG contains a link that the graphical editor cannot safely open. Open the source or use File View; the original file was not changed.');
      }
    }
    for (const child of node.childNodes || []) pending.push(child);
  }
}

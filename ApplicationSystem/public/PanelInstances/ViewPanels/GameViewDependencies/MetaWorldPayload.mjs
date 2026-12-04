// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/GameViewDependencies/MetaWorldPayload.mjs
// Extract the world JSON script without invoking a browser HTML parser on authored markup.

import { parse } from '../../../vendor/html-canonical-parser/parse5.mjs';

export function extractMetaWorldPayload(html) {
  const source = String(html || '');
  if (!source.includes('nodevision-metaworld')) return null;
  const pending = [parse(source)];
  while (pending.length) {
    const node = pending.pop();
    const id = node.attrs?.find(attribute => attribute.name === 'id')?.value;
    if (id === 'nodevision-metaworld') {
      const type = node.attrs?.find(attribute => attribute.name === 'type')?.value || '';
      if (node.namespaceURI !== 'http://www.w3.org/1999/xhtml' || node.tagName !== 'script' || type !== 'application/json') return null;
      return (node.childNodes || []).map(child => child.value || '').join('');
    }
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--) pending.push(node.childNodes[i]);
  }
  return null;
}

// Nodevision/ApplicationSystem/public/TemplateSystem/TemplateFormEnhancers.mjs
// Inspect template enhancement declarations without executing authored modules or loading document resources.

import { parse } from '../vendor/html-canonical-parser/parse5.mjs';

export function templateFormModule(content) {
  const source = String(content || '');
  if (!source) return '';
  const pending = [parse(source)];
  while (pending.length) {
    const node = pending.pop();
    const attribute = node.attrs?.find(item => item.name === 'data-nodevision-template-form-module');
    if (attribute) return attribute.value;
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--) pending.push(node.childNodes[i]);
  }
  return '';
}

export async function loadTemplateEnhancer(template) {
  if (templateFormModule(template?.content)) {
    throw new Error('Template enhancement modules are unavailable. Use a declarative template or edit the template source.');
  }
  return null;
}

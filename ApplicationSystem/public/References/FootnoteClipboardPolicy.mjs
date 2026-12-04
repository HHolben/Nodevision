// Nodevision/ApplicationSystem/public/References/FootnoteClipboardPolicy.mjs
// Inspect footnote clipboard HTML as inert data before browser parsing or insertion.

import { parse } from '../vendor/html-canonical-parser/parse5.mjs';

const htmlNamespace = 'http://www.w3.org/1999/xhtml';
const blockedElements = new Set(['script', 'style', 'iframe', 'object', 'embed', 'base', 'meta', 'link', 'template', 'img', 'picture', 'source', 'audio', 'video', 'track', 'form']);
const blockedAttributes = new Set(['src', 'srcset', 'srcdoc', 'background', 'poster', 'action', 'formaction', 'ping', 'is']);

export function inspectFootnoteClipboard(html) {
  const pending = [parse(String(html || ''))]; let hasNotes = false, unsupported = false;
  while (pending.length) {
    const node = pending.pop();
    if (node.tagName) {
      const attrs = new Map((node.attrs || []).map(attribute => [attribute.name, attribute.value]));
      const role = attrs.get('role'), href = attrs.get('href') || '';
      const parent = node.parentNode, ancestor = parent?.parentNode;
      const parentId = parent?.attrs?.find(attribute => attribute.name === 'id')?.value;
      const ancestorClass = ancestor?.attrs?.find(attribute => attribute.name === 'class')?.value || '';
      if (node.tagName === 'a' && (attrs.get('data-nv-reference') === 'footnote' ||
          (role === 'doc-noteref' && !attrs.has('data-nv-reference')) ||
          (parent?.tagName === 'sup' && /^#(?:footnote-|temp-note-|fn-)/.test(href)))) hasNotes = true;
      if (node.tagName === 'li' && (attrs.get('data-nv-note-kind') === 'footnote' || role === 'doc-footnote' ||
          parentId === 'footnotes-list' || (parent?.tagName === 'ol' && ancestorClass.split(/\s+/).includes('nv-footnotes')))) hasNotes = true;
      if (node.namespaceURI !== htmlNamespace || node.tagName.includes('-') || blockedElements.has(node.tagName)) unsupported = true;
      for (const [name, value] of attrs) {
        if (/^on/i.test(name) || blockedAttributes.has(name) ||
            (name === 'style' && /[\\(@]/.test(value)) ||
            (name === 'href' && /^(?:javascript|vbscript|data|blob):/i.test(value.replace(/[\u0000-\u0020\u007f-\u009f]/g, '')))) unsupported = true;
      }
    }
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--) pending.push(node.childNodes[i]);
  }
  return !hasNotes ? 'none' : unsupported ? 'unsupported' : 'safe';
}

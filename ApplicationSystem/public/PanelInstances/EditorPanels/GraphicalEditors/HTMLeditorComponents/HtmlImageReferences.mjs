// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlImageReferences.mjs
// Resolve responsive image candidates for presentation without changing authored source.

import { resolveNotebookReference, splitNotebookReferenceSuffix, toNotebookAssetUrl } from '../../../../utils/notebookPath.mjs';

export function resolveImageCandidate(reference, documentPath) {
  const value = String(reference || '');
  if (!value || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(value)) return value;
  if (value.startsWith('/') && !/^\/Notebook\//i.test(value)) return value;
  const resolved = resolveNotebookReference({ sourcePath: documentPath, reference: value });
  if (!resolved) return value;
  return toNotebookAssetUrl(resolved) + splitNotebookReferenceSuffix(value).suffix;
}

// The URL token extends to whitespace; commas inside data URLs belong to the URL.
// Trailing commas delimit descriptor-free candidates, as in the HTML srcset parser.
export function mapImageSrcset(srcset, map) {
  const text = String(srcset || '');
  let index = 0, result = '';
  while (index < text.length) {
    const start = index;
    while (index < text.length && /[\t\n\f\r ,]/.test(text[index])) index++;
    result += text.slice(start, index);
    const urlStart = index;
    while (index < text.length && !/[\t\n\f\r ]/.test(text[index])) index++;
    let urlEnd = index;
    while (urlEnd > urlStart && text[urlEnd - 1] === ',') urlEnd--;
    result += map(text.slice(urlStart, urlEnd)) + text.slice(urlEnd, index);
    if (urlEnd !== index) continue;
    const descriptorStart = index;
    let parentheses = 0;
    while (index < text.length) {
      const character = text[index++];
      if (character === '(') parentheses++;
      else if (character === ')' && parentheses) parentheses--;
      else if (character === ',' && !parentheses) break;
    }
    result += text.slice(descriptorStart, index);
  }
  return result;
}

export function resolveImageSrcset(srcset, documentPath) {
  return mapImageSrcset(srcset, value => resolveImageCandidate(value, documentPath));
}

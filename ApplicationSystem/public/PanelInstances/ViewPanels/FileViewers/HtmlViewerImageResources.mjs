// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/HtmlViewerImageResources.mjs
// Rewrite scoped resources in an inert tree before loading a restricted viewer frame.

import { parse } from '../../../vendor/html-canonical-parser/parse5.mjs';
import { normalizeNotebookFilesystemPath, toNotebookAssetUrl } from '../../../utils/notebookPath.mjs';
import { mapImageSrcset } from '../../EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlImageReferences.mjs';
import { createHtmlImageResources } from '../../EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlImageResources.mjs';
import { createDocumentMediaResources } from '../../../Resources/DocumentMediaResources.mjs';
import { prepareViewerScores, viewerScoreBridge } from './HtmlViewerScores.mjs';
import { executableLinkBridge } from './HtmlViewerLinkMarkup.mjs';
import { scoreRuntimeReferences } from '../../../ToolbarJSONfiles/publishedMidiIntegrity.mjs';

const escapeAttribute = value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;');

export async function prepareHtmlViewerImages(content, path, { request = fetch, origin = globalThis.location?.origin, signal } = {}) {
  const text = String(content || ''), tree = parse(text, { sourceCodeLocationInfo: true });
  const documentUrl = new URL(toNotebookAssetUrl(normalizeNotebookFilesystemPath(path)), origin).href;
  const nodes = [], stack = [tree];
  while (stack.length) {
    const node = stack.pop(); nodes.push(node);
    if (node.content) stack.push(node.content);
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--) stack.push(node.childNodes[i]);
  }
  const html = nodes.find(node => node.tagName === 'html');
  const head = html?.childNodes?.find(node => node.tagName === 'head');
  const base = nodes.find(node => node.tagName === 'base' && node.parentNode === head && node.attrs?.some(attr => attr.name === 'href'));
  let baseUrl = documentUrl;
  try { if (base) baseUrl = new URL(base.attrs.find(attr => attr.name === 'href').value, documentUrl).href; } catch {}
  const resources = createHtmlImageResources(path, { request, origin, baseUrl });
  const media = createDocumentMediaResources(path, { request, origin, baseUrl });
  const references = [], mediaReferences = [], changes = [];
  const display = value => !String(value || '').trim() ? value : (resources.display(value) || 'data:,');
  function add(node, attr, transform) {
    const location = node.sourceCodeLocation?.attrs?.[attr.name];
    if (!location) return;
    changes.push({ start: location.startOffset, end: location.endOffset, name: attr.name, value: attr.value, transform, node });
  }
  for (const node of nodes) {
    if (node.namespaceURI !== 'http://www.w3.org/1999/xhtml' || !['img', 'source', 'audio', 'video'].includes(node.tagName)) continue;
    const mediaKind = ['audio','video'].includes(node.tagName) ? node.tagName :
      node.tagName === 'source' && ['audio','video'].includes(node.parentNode?.tagName) ? node.parentNode.tagName : null;
    if (mediaKind) {
      const attr = node.attrs?.find(item => item.name === 'src');
      if (attr) { mediaReferences.push({ value:attr.value, kind:mediaKind }); add(node, attr, value => media.display(value, mediaKind)); }
      continue;
    }
    if (node.tagName === 'source' && node.parentNode?.tagName !== 'picture') continue;
    for (const attr of node.attrs || []) {
      if (attr.name === 'src' && node.tagName === 'img') { references.push(attr.value); add(node, attr, display); }
      else if (attr.name === 'srcset') {
        mapImageSrcset(attr.value, value => { references.push(value); return value; });
        add(node, attr, value => mapImageSrcset(value, display));
      }
    }
  }
  let scores;
  try { [,,scores] = await Promise.all([resources.prepare(references), media.prepare(mediaReferences), prepareViewerScores(nodes,path,request,signal)]); }
  catch (error) { resources.dispose(); media.dispose(); throw error; }
  const inertScript = node => {
    if (node.attrs?.some(attr => attr.name === 'src')) return false;
    const type = node.attrs?.find(attr => attr.name === 'type')?.value.trim().toLowerCase() || '';
    if (type === 'application/json' || type === 'application/ld+json') return true;
    const source = (node.childNodes || []).map(child => child.value || '').join('');
    if (!type || type === 'text/javascript' || type === 'application/javascript' || type === 'module') {
      try { JSON.parse(source); return true; } catch {}
      if (scores.length) {
        try { return scoreRuntimeReferences([{dataset:{script:source}}], path).length === 1; } catch {}
      }
    }
    return false;
  };
  // Classification preserves authored behavior; the response CSP is the script boundary.
  const passive = !nodes.some(node => (node.tagName === 'script' && !inertScript(node)) ||
    ['iframe', 'frame', 'object', 'embed', 'link', 'svg'].includes(node.tagName) ||
    (node.tagName === 'meta' && node.attrs?.some(attr => attr.name === 'http-equiv' && /refresh/i.test(attr.value))) ||
    (node.tagName === 'style' && node.childNodes?.some(child => /url\s*\(|@import/i.test(child.value || ''))) ||
    node.attrs?.some(attr => /^on/i.test(attr.name) || /^\s*javascript:/i.test(attr.value) ||
      attr.name === 'background' || attr.name === 'poster' || (attr.name === 'style' && /url\s*\(|@import/i.test(attr.value))));
  if (!passive) {
    const position = head?.sourceCodeLocation?.startTag?.endOffset ?? html?.sourceCodeLocation?.startTag?.endOffset ??
      tree.childNodes.find(node => node.nodeName === '#documentType')?.sourceCodeLocation?.endOffset ?? 0;
    changes.push({ start: position, end: position, insertion: executableLinkBridge(documentUrl) });
  }
  for (const score of scores) {
    let position=score.node.sourceCodeLocation.startTag.endOffset-1;
    if (text[position-1]==='/') position--;
    changes.push({start:position,end:position,insertion:` data-nv-view-score="${score.id}"`});
  }
  if (scores.length && !passive) {
    const position=head?.sourceCodeLocation?.startTag?.endOffset ?? html?.sourceCodeLocation?.startTag?.endOffset ??
      tree.childNodes.find(node=>node.nodeName==='#documentType')?.sourceCodeLocation?.endOffset ?? 0;
    changes.push({start:position,end:position,insertion:viewerScoreBridge(scores.map(score=>score.id))});
  }
  if (base) add(base, base.attrs.find(attr => attr.name === 'href'), () => baseUrl);
  const rewritten = new Set();
  for (const change of changes) {
    if (change.insertion) continue;
    change.result = change.transform(change.value);
    if ((change.name === 'src' || change.name === 'srcset') && change.result !== null && change.result !== change.value) {
      rewritten.add(change.node);
      if (change.node.tagName === 'source' && change.node.parentNode?.tagName === 'picture') {
        for (const child of change.node.parentNode.childNodes || []) if (child.tagName === 'img') rewritten.add(child);
      }
      if (change.node.tagName === 'source' && ['audio','video'].includes(change.node.parentNode?.tagName)) rewritten.add(change.node.parentNode);
    }
  }
  for (const node of rewritten) {
    const location = node.sourceCodeLocation?.attrs?.crossorigin;
    if (location) changes.push({ start: location.startOffset, end: location.endOffset, remove: true });
  }
  if (!base) {
    const position = head?.sourceCodeLocation?.startTag?.endOffset ?? html?.sourceCodeLocation?.startTag?.endOffset ??
      tree.childNodes.find(node => node.nodeName === '#documentType')?.sourceCodeLocation?.endOffset ?? 0;
    changes.push({ start: position, end: position, insertion: `<base href="${escapeAttribute(documentUrl)}">` });
  }
  let result = text, imageRewritten = scores.length > 0 || !passive;
  for (const change of changes.sort((a, b) => b.start - a.start)) {
    if (change.insertion) { result = result.slice(0, change.start) + change.insertion + result.slice(change.end); continue; }
    if (change.remove) { result = result.slice(0, change.start) + result.slice(change.end); continue; }
    const value = change.result;
    if (value === null || value === change.value) continue;
    if (change.name === 'src' || change.name === 'srcset') imageRewritten = true;
    result = result.slice(0, change.start) + `${change.name}="${escapeAttribute(value)}"` + result.slice(change.end);
  }
  return { html: result, imageRewritten, passive, scores: scores.map(({id,reference,config})=>({id,reference,config})), dispose: () => { resources.dispose(); media.dispose(); } };
}

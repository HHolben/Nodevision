// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlScoreSaveCopy.mjs
// This module prepares a separate HTML score document copy with Notebook-relative resource references rebased to the destination. Ambiguous document constructs are rejected instead of silently changing their meaning.
import { getRelativeNotebookReference, isExternalNotebookReference, resolveNotebookReference, splitNotebookReferenceSuffix, toNotebookAssetUrl } from '/utils/notebookPath.mjs';
import { scoreRuntimeReferences } from '/ToolbarJSONfiles/publishedMidiIntegrity.mjs';
import { verifyPublishedMidi } from '/ToolbarJSONfiles/installPublishedMidi.mjs';
import { resolveHtmlMidiScoreSource } from './HtmlMidiScoreSource.mjs';

export function validateHtmlCopyPath(path) {
  if (typeof path !== 'string' || !path || path !== path.trim() || /[\\\x00?#]/.test(path) || path.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(path) || path.split('/').some(part => !part || part === '.' || part === '..') || !/\.html?$/i.test(path)) throw Error('Choose a Notebook-relative .html or .htm path without dot segments.');
  return path.replace(/^Notebook\//i, '');
}
function rebaseReference(sourcePath, targetPath, reference) {
  const value = String(reference || '');
  if (!value || value.startsWith('/') || value.startsWith('#') || value.startsWith('?') || isExternalNotebookReference(value)) return value;
  const resolved = resolveNotebookReference({ sourcePath, reference: value });
  if (!resolved) throw Error(`Cannot safely rebase reference: ${value}`);
  return getRelativeNotebookReference({ sourcePath: targetPath, targetPath: resolved, suffix: splitNotebookReferenceSuffix(value).suffix });
}
export function rebaseHtmlScoreCopy(html, sourcePath, targetPath, parser = new DOMParser()) {
  sourcePath = validateHtmlCopyPath(sourcePath); targetPath = validateHtmlCopyPath(targetPath);
  if (sourcePath === targetPath) throw Error('Choose a different destination for the copy.');
  const doc = parser.parseFromString(html, 'text/html'), scripts = [...doc.querySelectorAll('script')], records = [];
  const differentDirectory = sourcePath.split('/').slice(0, -1).join('/') !== targetPath.split('/').slice(0, -1).join('/');
  if (doc.querySelector('base')) throw Error('Documents with a base URL cannot yet be safely copied with score references.');
  if (differentDirectory && doc.querySelector('template, [srcset], [srcdoc], [data-src], [data-url], [data-source], meta[http-equiv=refresh i]')) throw Error('This document uses base, template or srcset markup that cannot yet be safely rebased.');
  if (differentDirectory && [...doc.querySelectorAll('style, [style]')].some(node => /url\s*\(|@import|image-set\s*\(/i.test(node.localName === 'style' ? node.textContent : node.getAttribute('style')))) throw Error('This document has CSS URLs that cannot yet be safely rebased.');
  for (const script of scripts) {
    if (!script.textContent.includes('nodevision-published-midi')) {
      if (differentDirectory && (script.textContent.trim() || script.hasAttribute('src'))) throw Error('This document has scripts whose relative paths cannot be safely rebased.');
      continue;
    }
    const record = { dataset: { script: script.textContent } }, paths = scoreRuntimeReferences([record], sourcePath);
    if (paths.length !== 1) throw Error('The score runtime reference is invalid.');
    records.push(record); const relative = getRelativeNotebookReference({ sourcePath: targetPath, targetPath: paths[0] });
    script.textContent = `/* nodevision-published-midi */ import(${JSON.stringify('./' + relative)});`;
  }
  const scores = [...doc.querySelectorAll('[data-nv-midi-score]')], assets = [];
  if (scores.length && !records.length) throw Error('Save the original document to install its score runtime first.');
  for (const score of scores) {
    const source = resolveHtmlMidiScoreSource(sourcePath, score.getAttribute('data-nv-midi-score')); assets.push(source);
    score.setAttribute('data-nv-midi-score', getRelativeNotebookReference({ sourcePath: targetPath, targetPath: source }));
  }
  for (const element of doc.querySelectorAll('*')) for (const name of ['href', 'src', 'poster', 'action', 'formaction', 'cite', 'background', 'data']) {
    if (name === 'data' && element.localName !== 'object') continue;
    if (element.hasAttribute(name)) element.setAttribute(name, rebaseReference(sourcePath, targetPath, element.getAttribute(name)));
  }
  const serializer = new XMLSerializer();
  return { records, assets, content: [...doc.childNodes].map(node => node.nodeType === 1 ? node.outerHTML : serializer.serializeToString(node)).join('') };
}
export async function saveHtmlScoreCopy(context, targetPath) {
  const sourcePath = validateHtmlCopyPath(context.filePath), target = validateHtmlCopyPath(targetPath);
  const prepared = rebaseHtmlScoreCopy(context.getHTML(), sourcePath, target);
  if (!prepared.assets.length) throw Error('This copy command requires a document containing a linked MIDI score.');
  await verifyPublishedMidi(prepared.records, sourcePath);
  for (const asset of new Set(prepared.assets)) {
    const response = await fetch(toNotebookAssetUrl(asset), { cache: 'no-store' });
    if (!response.ok) throw Error(`MIDI source unavailable: ${asset} (HTTP ${response.status}).`);
  }
  const response = await fetch('/api/html-score-copy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sourcePath, targetPath: target, content: prepared.content }) });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) throw Error(result?.error || 'Could not save the HTML copy.');
  return result.path;
}

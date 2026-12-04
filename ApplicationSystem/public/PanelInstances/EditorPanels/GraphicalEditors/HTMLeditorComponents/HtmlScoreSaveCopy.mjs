// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlScoreSaveCopy.mjs
// This module prepares a separate HTML score document copy with Notebook-relative resource references rebased to the destination. Ambiguous document constructs are rejected instead of silently changing their meaning.
import { getRelativeNotebookReference, isExternalNotebookReference, resolveNotebookReference, splitNotebookReferenceSuffix, toNotebookAssetUrl } from '/utils/notebookPath.mjs';
import { scoreRuntimeReferences } from '/ToolbarJSONfiles/publishedMidiIntegrity.mjs';
import { verifyPublishedMidi } from '/ToolbarJSONfiles/installPublishedMidi.mjs';
import { resolveHtmlMidiScoreSource } from './HtmlMidiScoreSource.mjs';
import { scoreCopyTree } from './HtmlScoreCopyTree.mjs';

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
export function rebaseHtmlScoreCopy(html, sourcePath, targetPath) {
  sourcePath = validateHtmlCopyPath(sourcePath); targetPath = validateHtmlCopyPath(targetPath);
  if (sourcePath === targetPath) throw Error('Choose a different destination for the copy.');
  const tree = scoreCopyTree(html), { nodes, attribute, text } = tree;
  const scripts = nodes.filter(node => node.tagName === 'script'), records = [];
  const differentDirectory = sourcePath.split('/').slice(0, -1).join('/') !== targetPath.split('/').slice(0, -1).join('/');
  if (nodes.some(node => node.tagName === 'base')) throw Error('Documents with a base URL cannot yet be safely copied with score references.');
  const hasAmbiguousMarkup = nodes.some(node => node.tagName === 'template' ||
    ['srcset', 'srcdoc', 'data-src', 'data-url', 'data-source'].some(name => attribute(node, name)) ||
    (node.tagName === 'meta' && attribute(node, 'http-equiv')?.value.toLowerCase() === 'refresh'));
  if (differentDirectory && hasAmbiguousMarkup) throw Error('This document uses base, template or srcset markup that cannot yet be safely rebased.');
  const hasCssResources = nodes.some(node => /url\s*\(|@import|image-set\s*\(/i.test(
    node.tagName === 'style' ? text(node) : attribute(node, 'style')?.value || ''));
  if (differentDirectory && hasCssResources) throw Error('This document has CSS URLs that cannot yet be safely rebased.');
  for (const script of scripts) {
    const scriptText = text(script);
    if (!scriptText.includes('nodevision-published-midi')) {
      if (differentDirectory && (scriptText.trim() || attribute(script, 'src'))) throw Error('This document has scripts whose relative paths cannot be safely rebased.');
      continue;
    }
    const record = { dataset: { script: scriptText } }, paths = scoreRuntimeReferences([record], sourcePath);
    if (paths.length !== 1) throw Error('The score runtime reference is invalid.');
    records.push(record); const relative = getRelativeNotebookReference({ sourcePath: targetPath, targetPath: paths[0] });
    tree.setText(script, `/* nodevision-published-midi */ import(${JSON.stringify('./' + relative)});`);
  }
  const scores = nodes.filter(node => attribute(node, 'data-nv-midi-score')), assets = [];
  if (scores.length && !records.length) throw Error('Save the original document to install its score runtime first.');
  for (const score of scores) {
    const source = resolveHtmlMidiScoreSource(sourcePath, attribute(score, 'data-nv-midi-score').value); assets.push(source);
    tree.setAttribute(score, 'data-nv-midi-score', getRelativeNotebookReference({ sourcePath: targetPath, targetPath: source }));
  }
  for (const element of nodes) for (const name of ['href', 'src', 'poster', 'action', 'formaction', 'cite', 'background', 'data']) {
    if (name === 'data' && element.tagName !== 'object') continue;
    if (attribute(element, name)) tree.setAttribute(element, name, rebaseReference(sourcePath, targetPath, attribute(element, name).value));
  }
  return { records, assets, content: tree.serialize() };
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

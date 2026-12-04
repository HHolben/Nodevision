// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlSourceDocument.mjs
// This module preserves the parsed HTML document shell and inert source nodes while projecting editable head and body content into the graphical editor and serializing ordinary HTML again.

import { createHtmlSourceProvenance } from './HtmlSourceProvenance.mjs';
import { createHtmlEmbeddedProjection } from './HtmlEmbeddedProjection.mjs';
import { createHtmlCanonicalDocument } from './HtmlCanonicalDocument.mjs';
import { randomId } from '../../../../utils/randomId.mjs';
import { restoreEditorHandlerScripts } from '../../../Common/Layers/HtmlEditorInertScripts.mjs';
// Script records retain the existing hidden-script editing contract; comments keep position.
export function createHtmlSourceDocument({ head, body, hidden, canonical: ownCanonical = false }) {
  const owner = body.ownerDocument;
  const parser = new owner.defaultView.DOMParser();
  const serializer = new owner.defaultView.XMLSerializer();
  const prefix = `nv-source-${randomId(owner.defaultView.crypto)}:`;
  let sourceDocument;
  let canonical;
  let originalContent = '';
  let nextId = 0;
  const retained = new Map();
  const embedded = createHtmlEmbeddedProjection(owner);
  const provenance = createHtmlSourceProvenance(body, { isPrivateAttribute: embedded.isPrivateAttribute });
  body.__nvSourceProvenance = provenance;

  function projectChildren(source, target, canonicalSource = source) {
    if (canonical && source.childNodes.length !== canonicalSource.childNodes.length) throw new Error('The HTML projection differs from its canonical source.');
    for (let index = 0; index < source.childNodes.length; index++) {
      const child = source.childNodes[index];
      const clone = child.cloneNode(true);
      canonical?.bindTree(canonicalSource.childNodes[index], clone);
      protect(clone);
      if (clone.__nvSourceReplacement) target.append(clone.__nvSourceReplacement);
      else target.append(clone);
    }
  }

  function protect(node) {
    if (node.nodeType !== 1) return;
    // Templates are already inert, including their scripts and nested templates.
    if (node.localName === 'template') return;
    const placeholder = embedded.project(node);
    if (placeholder) {
      canonical?.associateReplacement(node, placeholder);
      if (node.parentNode) node.replaceWith(placeholder);
      else node.__nvSourceReplacement = placeholder;
      return;
    }
    // Educational JSON-LD is inert document data and participates in ordinary body history.
    if(node.matches('script[type="application/ld+json"][data-nv-education]'))return;
    if (['script', 'base', 'meta'].includes(node.localName)) {
      const id = prefix + nextId++;
      retained.set(id, node.cloneNode(true));
      if (node.localName === 'script') {
        const record = owner.createElement('div');
        record.dataset.sourceId = id;
        record.dataset.script = node.textContent;
        hidden.append(record);
      }
      const marker = owner.createComment(id);
      canonical?.associateReplacement(node, marker);
      if (node.parentNode) node.replaceWith(marker);
      else node.__nvSourceReplacement = marker;
      return;
    }
    for (const child of [...node.childNodes]) protect(child);
  }

  function restore(target, records) {
    const walker = owner.createTreeWalker(target, 128 /* SHOW_COMMENT */);
    const markers = [];
    while (walker.nextNode()) {
      if (walker.currentNode.data.startsWith(prefix) && !retained.has(walker.currentNode.data)) {
        throw new Error('The HTML source association is stale or invalid.');
      }
      if (retained.has(walker.currentNode.data)) markers.push(walker.currentNode);
    }
    for (const marker of markers) {
      const original = retained.get(marker.data).cloneNode(true);
      if (original.localName === 'script') {
        const record = records.get(marker.data);
        if (!record) {
          if (ownCanonical) throw new Error('The HTML script source association is missing.');
          marker.remove(); continue;
        }
        original.textContent = record.dataset.script;
      }
      marker.replaceWith(original);
    }
  }

  // Loading is shared by initial render and setEditorHTML; reject non-HTML source explicitly.
  function load(content, prepared = null) {
    const text = String(content ?? '');
    if (/<\?(?:php\b|=|xml\b)/i.test(text)) {
      throw new Error('PHP and XML source must be edited in the source editor; graphical HTML cannot preserve their syntax.');
    }
    const parsed = parser.parseFromString(text, 'text/html');
    if (canonical && canonical !== prepared?.canonical) canonical.dispose();
    sourceDocument = parsed;
    if (ownCanonical) canonical = prepared?.canonical || createHtmlCanonicalDocument(parsed, serializeDocument, randomId(owner.defaultView.crypto));
    canonical?.resetProjection?.();
    originalContent = prepared?.originalContent ?? text;
    retained.clear();
    embedded.reset();
    head.replaceChildren();
    body.replaceChildren();
    hidden.replaceChildren();
    const headStage = owner.createElement('div'), bodyStage = owner.createElement('div');
    canonical?.associateNode(prepared?.body || parsed.body, body);
    projectChildren(parsed.head, headStage, prepared?.head || parsed.head);
    projectChildren(parsed.body, bodyStage, prepared?.body || parsed.body);
    provenance.capture(headStage, bodyStage);
    for (const element of [...headStage.querySelectorAll('*'), ...bodyStage.querySelectorAll('*')]) {
      for (const attribute of [...element.attributes]) {
        if (/^on/i.test(attribute.name)) provenance.resolveAttribute(element, attribute.name, null);
        if (['href', 'src'].includes(attribute.name) && /^javascript:/i.test(attribute.value.trim())) {
          provenance.resolveAttribute(element, attribute.name, 'about:blank');
        }
      }
      if (element.localName === 'iframe') provenance.resolveAttribute(element, 'sandbox', '');
    }
    head.append(...headStage.childNodes);
    body.append(...bodyStage.childNodes);
    body.dataset.nvDocumentBodyStyle = parsed.body.getAttribute('style') || '';
    return parsed;
  }

  function serializeDocument(document) {
    return [...document.childNodes].map(node => node.nodeType === 1
      ? node.outerHTML : serializer.serializeToString(node)).join('');
  }

  // Serialize detached clones only; author scripts never enter the live application document.
  function serialize(bodyClone, { supportHeadHtml = '' } = {}) {
    // Copy the shell without cloning the entire original body just to discard it.
    const result = sourceDocument.cloneNode(false);
    for (const node of sourceDocument.childNodes) {
      if (node !== sourceDocument.documentElement) { result.append(node.cloneNode(true)); continue; }
      const shell = node.cloneNode(false);
      for (const child of node.childNodes) shell.append(child.cloneNode(child !== sourceDocument.head && child !== sourceDocument.body));
      result.append(shell);
    }
    result.head.replaceChildren(...provenance.clean(head.cloneNode(true)).childNodes);
    result.body.replaceChildren(...bodyClone.childNodes);
    restoreEditorHandlerScripts(result.body);
    embedded.restore(result);
    const records = new Map();
    for (const record of hidden.children) {
      const id = record.dataset.sourceId;
      if (ownCanonical && id && records.has(id)) throw new Error('The HTML script source association is duplicated.');
      if (id) records.set(id, record);
    }
    restore(result.head, records);
    restore(result.body, records);
    for (const record of hidden.children) {
      if (record.dataset.sourceId || !Object.hasOwn(record.dataset, 'script')) continue;
      const script = result.createElement('script');
      script.textContent = record.dataset.script;
      result.body.append(script);
    }
    const style = body.dataset.nvDocumentBodyStyle || '';
    if (style !== (sourceDocument.body.getAttribute('style') || '')) {
      if (style) result.body.setAttribute('style', style);
      else result.body.removeAttribute('style');
    }
    if (supportHeadHtml) {
      const template = result.createElement('template');
      template.innerHTML = supportHeadHtml;
      result.head.append(template.content);
    }
    return serializeDocument(result);
  }

  return {
    load, serialize, provenance,
    get canonical() { return canonical; },
    dispose() { canonical?.dispose(); embedded.dispose(); provenance.dispose(); retained.clear(); },
    styleSources: () => ({ base: sourceDocument.querySelector('base[href]')?.getAttribute('href') || '',
      elements: [...head.querySelectorAll('style, link[rel~="stylesheet"]'), ...body.querySelectorAll('style, link[rel~="stylesheet"]')] }),
    has: selector => Boolean(sourceDocument.querySelector(selector)),
    get originalContent() { return originalContent; },
  };
}

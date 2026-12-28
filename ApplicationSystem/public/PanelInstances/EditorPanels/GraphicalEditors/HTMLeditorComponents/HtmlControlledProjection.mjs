// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlControlledProjection.mjs
// This module constructs a restricted editing projection from canonical nodes without parsing authored markup in a browser.

import { safeArduinoInlineStyle } from '../ArduinoDynamicStyles.mjs';
import { controlledAttribute, controlledElement, controlledStyle } from './HtmlControlledPolicy.mjs';
import { markHtmlEmbeddedPlaceholder } from './HtmlEmbeddedProjection.mjs';

export function createHtmlControlledProjection({ head, body, hidden, resources = null, iotControls = false, iotForms = false }) {
  const document = body.ownerDocument;
  let prepared, disposed = false, owned = new WeakSet();
  const live = () => { if (disposed) throw new Error('The controlled projection is disposed.'); };
  const isImageElement = source => resources && source.namespaceURI === 'http://www.w3.org/1999/xhtml' &&
    (source.localName === 'img' || source.localName === 'picture' || (source.localName === 'source' && source.parentNode?.localName === 'picture'));
  const isMidiScore = source => source.nodeType === 1 && source.getAttribute('data-nv-midi-score') !== null;
  const numericInput = source => iotControls && source.namespaceURI === 'http://www.w3.org/1999/xhtml' && source.localName === 'input' && ['number','range'].includes(source.getAttribute('type')) && /^[A-Za-z0-9_-]{1,64}$/.test(source.getAttribute('data-nv-iot-widget') || '');
  const formTags = new Set(['button','input','textarea','select','option','optgroup','label','form','fieldset','legend']);
  const formElement = source => iotForms && source.namespaceURI === 'http://www.w3.org/1999/xhtml' && formTags.has(source.localName);
  const canProject = source => !isMidiScore(source) && (controlledElement(source) || isImageElement(source) || formElement(source) || numericInput(source) || (iotControls && source.namespaceURI === 'http://www.w3.org/1999/xhtml' && source.localName === 'button'));
  function project(source) {
    const canonical = prepared.canonical;
    let node;
    if (source.nodeType === 3) node = document.createTextNode(source.data);
    else if (source.nodeType === 8) node = document.createComment(source.data);
    else if (source.nodeType === 1 && canProject(source)) {
      node = document.createElementNS(source.namespaceURI, source.localName);
      for (const attribute of source.attributes || []) if (controlledAttribute(attribute) || (iotControls && ((attribute.name === 'data-nv-iot-widget' && /^[A-Za-z0-9_-]{1,64}$/.test(attribute.value)) || (['data-nv-iot-true', 'data-nv-iot-false'].includes(attribute.name) && attribute.value.length <= 100) || (attribute.name === 'data-nv-iot-interval' && /^[0-9]{1,6}$/.test(attribute.value))))) node.setAttribute(attribute.name, attribute.value);
      if (formElement(source)) {
        for (const name of ['name','for','placeholder','value','min','max','step','width','height','checked','selected','disabled','required','multiple','rows','cols']) {
          const value = source.getAttribute(name);
          if (value !== null && value.length <= 1024) node.setAttribute(name, value);
        }
        if (source.localName === 'input') {
          const type = (source.getAttribute('type') || 'text').toLowerCase();
          if (['text','number','email','password','search','tel','url','date','time','datetime-local','checkbox','radio','range','color','file'].includes(type)) node.setAttribute('type', type);
          if (type === 'file') node.disabled = true;
        }
      }
      if (iotControls && source.localName === 'button') { node.setAttribute('type', 'button'); node.disabled = true; }
      if (numericInput(source)) { node.setAttribute('type',source.getAttribute('type'));for(const name of ['min','max','step','value']) { const value=source.getAttribute(name);if (value!==null && /^(?:0|[1-9][0-9]{0,9})$/.test(value) && Number(value)<=0xffffffff) node.setAttribute(name,value); } node.disabled=true; }
      const style = iotForms ? safeArduinoInlineStyle(source.getAttribute('style')) : controlledStyle(source.getAttribute('style'));
      if (style) node.setAttribute('style', style);
      if (source.localName === 'img' || source.localName === 'source') {
        node.setAttribute('referrerpolicy', 'no-referrer');
        for (const name of ['width', 'height']) {
          const value = source.getAttribute(name);
          if (value && /^\d{1,5}$/.test(value) && Number(value) > 0 && Number(value) <= 10000) node.setAttribute(name, value);
        }
        for (const name of ['media', 'sizes', 'type']) {
          const value = source.getAttribute(name);
          if (value && value.length <= 1024) node.setAttribute(name, value);
        }
        const src = source.getAttribute('src'), srcset = source.getAttribute('srcset');
        if (source.localName === 'img' && src) { const resolved = resources.display(src); if (resolved) node.setAttribute('src', resolved); }
        if (srcset) node.setAttribute('srcset', resources.resolveSrcset(srcset));
      }
    } else if (source.nodeType === 1) {
      node = markHtmlEmbeddedPlaceholder(document.createElement('span'), source.localName || 'content');
      node.setAttribute('contenteditable', 'false'); node.setAttribute('role', 'note');
      node.textContent = `[${isMidiScore(source) ? 'MIDI score' : source.localName || 'Unsupported'} content is inactive in the editor]`;
      for (const child of node.childNodes) owned.add(child);
    } else throw new Error('An unsupported canonical node cannot be projected.');
    owned.add(node); canonical.associateNode(source, node);
    return node;
  }
  function load(_content, next) {
    live();
    if (!next?.canonical || !next.body) throw new Error('A canonical HTML document is required.');
    prepared = next;
    const canonical = prepared.canonical, stage = document.createDocumentFragment();
    owned = new WeakSet([head, body, hidden]);
    canonical.resetProjection(); canonical.associateNode(prepared.body, body);
    const queue = [...prepared.body.childNodes].reverse().map(source => ({ source, parent: stage }));
    while (queue.length) {
      const { source, parent } = queue.pop(), node = project(source);
      parent.appendChild(node);
      if (source.nodeType === 1 && canProject(source)) {
        const children = source.childNodes;
        for (let i = children.length - 1; i >= 0; i--) queue.push({ source: children[i], parent: node });
      }
    }
    head.replaceChildren(); hidden.replaceChildren(); body.replaceChildren(stage);
  }
  function snapshot() {
    live();
    const records = [], stack = [hidden, head, body];
    while (stack.length) {
      const node = stack.pop();
      if (!owned.has(node)) throw new Error('The editing projection contains an unrecognized node.');
      records.push([node.nodeType, node.localName || null, node.namespaceURI || null,
        node.nodeType === 3 || node.nodeType === 8 ? node.data : null,
        [...(node.attributes || [])].map(a => [a.namespaceURI || null, a.name, a.value]), node.childNodes.length,
        prepared.canonical.idForProjection(node)]);
      for (let i = node.childNodes.length - 1; i >= 0; i--) stack.push(node.childNodes[i]);
    }
    return JSON.stringify(records);
  }
  return Object.freeze({ load, snapshot, get canonical() { return prepared?.canonical; },
    authoredStyle(element) {
      const id = prepared.canonical.idForProjection(element);
      if (!id) throw new Error('The selected element has no canonical source association.');
      return prepared.canonical.inspect(id).attributes.find(attribute => attribute.name === 'style')?.value ?? null;
    },
    projectStyle(value) {
      const result = controlledStyle(value);
      if (result === null) throw new Error('This inline style contains unsupported declarations and cannot be edited in the isolated editor.');
      return result || null;
    },
    get originalContent() { return prepared?.originalContent; },
    dispose() { disposed = true; prepared = null; } });
}

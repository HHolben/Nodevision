// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameAttributes.mjs
// Coordinate checked canonical attribute edits with safe image presentation values.

import { mapImageSrcset } from './HtmlImageReferences.mjs';

export function createHtmlFrameAttributes({ current, surface, html, transaction, getSource, getResources, getRevision }) {
  function setAttribute(element, name, value, record = true) {
    current();
    const root = surface.root(), source = getSource(), resources = getResources();
    const dimension = ['width', 'height'].includes(name);
    const validDimension = value === null || (/^\d{1,5}$/.test(value) && Number(value) >= 1 && Number(value) <= 10000);
    if (!element || element.nodeType !== 1 || element === root || !root.contains(element) ||
        !(['title', 'aria-label', 'alt'].includes(name) || (element.localName === 'img' && ['src', 'srcset', 'width', 'height'].includes(name))) ||
        (value !== null && typeof value !== 'string') || (record && dimension && !validDimension)) {
      throw new Error('An element in this editor and a supported attribute value are required.');
    }
    if (element.closest('[contenteditable="false"]')) throw new Error('This content is not editable.');
    html();
    const id = source.canonical.idForProjection(element);
    const before = ['src', 'srcset', 'width', 'height'].includes(name) ? source.canonical.inspect(id).attributes.find(attribute => attribute.name === name)?.value ?? null : element.getAttribute(name);
    const previousDisplay = element.getAttribute(name);
    const write = next => next === null ? element.removeAttribute(name) : element.setAttribute(name, next);
    const display = name === 'src' ? resources?.display(value) : name === 'srcset' && value !== null ? resources?.resolveSrcset(value) :
      dimension && !validDimension ? null : value;
    return transaction(element, { type: name === 'title' ? 'title' : 'attribute', name, value, expected: before }, () => write(display ?? null), () => write(previousDisplay), record);
  }
  async function setImageAttribute(element, name, value) {
    if (!['src', 'srcset'].includes(name)) return setAttribute(element, name, value);
    current(); html();
    const source = getSource(), id = source.canonical.idForProjection(element);
    if (!id || element.localName !== 'img' || !surface.root().contains(element)) throw new Error('An image in this editor is required.');
    const before = source.canonical.inspect(id).attributes.find(attribute => attribute.name === name)?.value ?? null;
    const revision = getRevision();
    const references = [];
    if (name === 'srcset') mapImageSrcset(value || '', item => { references.push(item); return item; });
    else if (value) references.push(value);
    await getResources().prepare(references);
    current();
    const canonical = getSource().canonical;
    if (getRevision() !== revision || canonical.projectionForId(id) !== element ||
        (canonical.inspect(id).attributes.find(attribute => attribute.name === name)?.value ?? null) !== before) {
      throw new Error('The image changed while its source was being authorized.');
    }
    return setAttribute(element, name, value);
  }
  return { setAttribute, setImageAttribute, setTitle: (element, value, record = true) => setAttribute(element, 'title', value, record) };
}

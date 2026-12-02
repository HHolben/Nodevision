// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameStyle.mjs
// This module applies a narrow set of inline styles through canonical transactions while preserving existing authored declarations.

const values = Object.freeze({ 'font-weight': ['normal', 'bold'], 'text-align': ['left', 'right', 'center', 'justify'] });

export function createHtmlFrameStyle({ current, root, snapshot, transaction, source = () => null }) {
  const authored = element => source()?.authoredStyle ? source().authoredStyle(element) : element.getAttribute('style');
  const projected = value => source()?.projectStyle ? source().projectStyle(value) : value;
  function assertElement(element) {
    current();
    if (!element || element.nodeType !== 1 || element === root() || !root().contains(element) ||
        element.closest('[contenteditable="false"]')) throw new Error('An editable element in this editor is required.');
  }
  function write(element, value, record, property = null, expectedValue = null) {
    assertElement(element);
    snapshot();
    const before = authored(element), beforeProjection = element.getAttribute('style'), nextProjection = projected(value);
    const set = next => next === null ? element.removeAttribute('style') : element.setAttribute('style', next);
    return transaction(element, { type: 'attribute', name: 'style', value, expected: before }, () => {
      set(nextProjection);
      if (property && (element.style.getPropertyValue(property) !== expectedValue || element.style.getPropertyPriority(property))) {
        throw new Error('The existing inline CSS prevents this style from being applied safely.');
      }
    }, () => set(beforeProjection), record);
  }
  function setStyle(element, property, value) {
    if (!Object.hasOwn(values, property) || !values[property].includes(value)) throw new Error('This style value is not supported.');
    assertElement(element); snapshot();
    if (element?.style?.getPropertyValue(property) === value && !element.style.getPropertyPriority(property)) return false;
    const before = authored(element);
    const next = `${before || ''}${before ? '; ' : ''}${property}: ${value};`;
    return write(element, next, true, property, value);
  }
  return Object.freeze({ setStyle, authored, replay: (element, value) => write(element, value, false) });
}

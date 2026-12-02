// Nodevision/scripts/benchmark-html-controlled-projection.mjs
// This development tool measures canonical parsing and controlled projection construction using inert DOM doubles.

import { performance } from 'node:perf_hooks';
import { createConfinedHtmlCanonical } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlConfinedCanonical.mjs';
import { createHtmlControlledProjection } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlControlledProjection.mjs';

class Node {
  constructor(type, name = null, data = '') { this.nodeType = type; this.localName = name; this.namespaceURI = type === 1 ? 'http://www.w3.org/1999/xhtml' : null; this.data = data; this.childNodes = []; this.attrs = []; }
  get attributes() { return this.attrs; }
  setAttribute(name, value) { this.attrs.push({ name, value, namespaceURI: null }); }
  set textContent(value) { this.childNodes = [new Node(3, null, value)]; }
  appendChild(node) { if (node.nodeType === 11) this.childNodes.push(...node.childNodes); else this.childNodes.push(node); }
  replaceChildren(...nodes) { this.childNodes = []; for (const node of nodes) this.appendChild(node); }
}
const document = { createElement: name => new Node(1, name), createElementNS: (_ns, name) => new Node(1, name),
  createTextNode: value => new Node(3, null, value), createComment: value => new Node(8, null, value), createDocumentFragment: () => new Node(11) };
const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
for (const count of [100, 1000, 10000]) {
  const source = `<!doctype html><html><body>${'<p title="safe">Example text</p>'.repeat(count)}</body></html>`;
  const times = { parse: [], build: [], snapshot: [], rebuild: [] };
  for (let run = 0; run < 3; run++) {
    const start = performance.now(), prepared = createConfinedHtmlCanonical(source), parsed = performance.now();
    const body = new Node(1, 'div'); body.ownerDocument = document;
    const projection = createHtmlControlledProjection({ head: new Node(1, 'div'), body, hidden: new Node(1, 'div') });
    projection.load(source, prepared); const built = performance.now();
    projection.snapshot(); const checked = performance.now();
    projection.load(prepared.canonical.html(), prepared); const rebuilt = performance.now();
    times.parse.push(parsed - start); times.build.push(built - parsed); times.snapshot.push(checked - built); times.rebuild.push(rebuilt - checked);
    projection.dispose(); prepared.dispose();
    globalThis.gc?.();
  }
  console.log(JSON.stringify({ paragraphs: count, bytes: source.length, milliseconds: Object.fromEntries(Object.entries(times).map(([name, values]) => [name, Number(median(values).toFixed(2))])) }));
}

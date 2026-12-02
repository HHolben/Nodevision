// Nodevision/scripts/benchmark-html-canonical.mjs
// This computational benchmark measures canonical bookkeeping over synthetic node doubles; it does not measure browser parsing, layout or interaction.
import { performance } from 'node:perf_hooks';
import { createHtmlCanonicalDocument } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlCanonicalDocument.mjs';

class Node {
  constructor(type, data = '') { this.nodeType = type; this.data = data; this.childNodes = []; }
  append(node) { this.childNodes.push(node); node.parentNode = this; }
}
const sizes = [100, 1000, 10000], results = [];
for (const count of sizes) {
  const document = new Node(9), body = new Node(1), projection = new Node(1);
  document.append(body);
  for (let i = 0; i < count; i++) {
    const source = new Node(3, `paragraph ${i}`), projected = new Node(3, source.data);
    body.append(source); projection.append(projected);
  }
  const serialize = () => '<html><body>' + body.childNodes.map(node => node.data).join('') + '</body></html>';
  let start = performance.now();
  const canonical = createHtmlCanonicalDocument(document, serialize, 'benchmark');
  const initializeMs = performance.now() - start;
  start = performance.now(); canonical.bindTree(body, projection);
  const associateMs = performance.now() - start;
  const id = canonical.idForProjection(projection.childNodes[0]);
  const samples = [];
  for (let i = 0; i < 50; i++) {
    start = performance.now();
    canonical.transact({ id, type: 'text', value: `updated ${i}` }, () => {});
    samples.push(performance.now() - start);
  }
  start = performance.now(); canonical.html(); const cachedReadMs = performance.now() - start;
  samples.sort((a, b) => a - b);
  results.push({ nodes: count, initializeMs, associateMs, transactionMedianMs: samples[25], transactionP95Ms: samples[47], cachedReadMs });
  canonical.dispose();
}
console.log(JSON.stringify({ scope: 'synthetic node doubles; no browser, parsing, frame, DOM serialization, layout, I/O or memory measurement', results }, null, 2));

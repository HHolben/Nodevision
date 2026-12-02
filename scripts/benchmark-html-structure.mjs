// Nodevision/scripts/benchmark-html-structure.mjs
// This tool measures canonical subtree operations and estimated history retention without simulating browser rendering.

import { performance } from 'node:perf_hooks';
import { createConfinedHtmlCanonical } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlConfinedCanonical.mjs';

const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
for (const count of [100, 1000, 10000]) {
  const html = `<!doctype html><html><body><div>${'<p>text <template><script>keep()</script></template></p>'.repeat(count)}<object data="child.html"></object></div><section></section></body></html>`;
  const measurements = { prepareDuplicateMs: [], duplicateMs: [], deleteMs: [], restoreMs: [], moveMs: [], estimatedSubtreeBytes: [] };
  for (let run = 0; run < 3; run++) {
    const model = createConfinedHtmlCanonical(html, `structure-benchmark-${run}`), canonical = model.canonical;
    const [source, destination] = model.body.childNodes;
    const sourceId = canonical.idForNode(source), destinationId = canonical.idForNode(destination);
    const parentId = canonical.idForNode(model.body);
    let start = performance.now();
    const token = canonical.prepareStructure({ type: 'duplicate', id: sourceId });
    measurements.prepareDuplicateMs.push(performance.now() - start); measurements.estimatedSubtreeBytes.push(token.retainedBytes);
    start = performance.now(); canonical.transact({ type: 'attach', token, parentId, beforeId: null }, () => {});
    measurements.duplicateMs.push(performance.now() - start);
    const position = canonical.placement(token.id);
    start = performance.now(); canonical.transact({ type: 'detach', token, expected: position }, () => {});
    measurements.deleteMs.push(performance.now() - start);
    start = performance.now(); canonical.transact({ type: 'attach', token, ...position }, () => {});
    measurements.restoreMs.push(performance.now() - start);
    start = performance.now(); canonical.transact({ type: 'move', id: token.id, expected: position, parentId: destinationId, beforeId: null }, () => {});
    measurements.moveMs.push(performance.now() - start);
    model.dispose();
  }
  console.log(JSON.stringify({ paragraphs: count, htmlBytes: Buffer.byteLength(html), runs: 3,
    ...Object.fromEntries(Object.entries(measurements).map(([name, values]) => [name, median(values)])) }));
}

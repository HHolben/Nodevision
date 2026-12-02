// Nodevision/scripts/benchmark-html-confined.mjs
// This tool measures real parser and canonical-model computation without claiming browser performance.

import { performance } from 'node:perf_hooks';
import { createConfinedHtmlCanonical } from '../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlConfinedCanonical.mjs';

const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
for (const count of [100, 1000, 10000]) {
  const html = `<!doctype html><html><head><style>@import url(https://example.test/a.css)</style></head><body>${
    Array.from({ length: count }, (_, index) => `<p data-index="${index}">text ${index}<template><script>authored()</script></template></p>`).join('')
  }<object data="child.html"><embed src="movie.bin"></object></body></html>`;
  const initialization = [], transaction = [], reorder = [], snapshot = [];
  for (let run = 0; run < 5; run++) {
    let start = performance.now();
    const model = createConfinedHtmlCanonical(html, `benchmark-${run}`);
    initialization.push(performance.now() - start);
    const text = model.body.childNodes[0].childNodes[0];
    start = performance.now();
    model.canonical.transact({ type: 'text', id: model.canonical.idForNode(text), value: 'edited' }, () => {});
    transaction.push(performance.now() - start);
    const elementId = model.canonical.idForNode(model.body.childNodes[0]);
    const position = model.canonical.placement(elementId);
    start = performance.now();
    model.canonical.transact({ type: 'reorder', id: elementId, expected: position.beforeId, value: null }, () => {});
    reorder.push(performance.now() - start);
    start = performance.now(); model.canonical.html(); snapshot.push(performance.now() - start);
    model.dispose();
  }
  console.log(JSON.stringify({ paragraphs: count, htmlBytes: Buffer.byteLength(html), initializationMs: median(initialization),
    textTransactionMs: median(transaction), reorderTransactionMs: median(reorder), cachedSnapshotMs: median(snapshot), runs: 5 }));
}

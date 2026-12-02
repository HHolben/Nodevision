// Exercise the real graphical HTML entry point and save hook against semantic fixtures.
import { sourceFixture, documentSignature } from './html-source-fixtures.mjs';
import { checkHtmlTransactions } from './html-transactions-browser.mjs';
import { auditPreservation } from './html-preservation-audit.mjs';
import { auditResources } from './html-resource-audit.mjs';
const output = document.getElementById('result');
const ok = (value, message) => { if (!value) throw new Error(message); };
const errors = [];
window.addEventListener('unhandledrejection', event => errors.push(String(event.reason)));
try {
  window.NodevisionState = {};
  const nativeFetch = window.fetch.bind(window);
  const saves = [];
  window.fetch = async (url, options = {}) => {
    const path = String(url);
    if (path.startsWith('/Notebook/')) return new Response(sourceFixture);
    if (path === '/api/save') {
      saves.push(JSON.parse(options.body));
      return Response.json({ success: true });
    }
    if (path.includes('recent') || path.includes('Recent')) return Response.json({ entries: [] });
    return nativeFetch(url, options);
  };
  const { renderEditor } = await import('/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditor.mjs');
  const container = document.getElementById('editor');
  const cleanup = await renderEditor('source.html', container);
  const context = container.__nvHtmlEditorContext;
  ok(context, 'active HTML context was mounted');
  const actual = context.getHTML();
  ok(documentSignature(actual) === documentSignature(sourceFixture), 'no-op preserves the complete parsed document semantics');
  ok(!window.__authoredScriptExecuted, 'authored scripts stay inert in editor');
  ok(!document.querySelector('base'), 'authored base does not retarget application URLs');
  const root = context.getEditorElement();
  ok(!root.querySelector('object, embed'), 'embedded documents use inert editing placeholders');
  ok(root.textContent.includes('Embedded object content is inactive'), 'embedded-document placeholder is visible');
  ok(root.textContent.includes('Embedded embed content is inactive'), 'embedded-media placeholder is visible');
  root.querySelector('#editable').firstChild.textContent = 'changed ';
  const expected = sourceFixture.replace('alpha ', 'changed ');
  ok(documentSignature(context.getHTML()) === documentSignature(expected), 'one text edit retains all unrelated source semantics');
  await context.save();
  ok(saves.length === 1 && saves[0].path === 'source.html' && saves[0].sourcePath === 'source.html', 'save uses owning file');
  ok(documentSignature(saves[0].content) === documentSignature(expected), 'save request retains source semantics');
  await auditPreservation(context, ok);
  await auditResources(context, renderEditor, ok);
  await checkHtmlTransactions({ context, container, renderEditor, ok });
  cleanup?.();
  let frameDiskContent = sourceFixture;
  const previousFetch = window.fetch;
  window.fetch = async (url, options = {}) => {
    if (String(url) === '/Notebook/source.html') return new Response(frameDiskContent);
    if (String(url) === '/api/save') frameDiskContent = JSON.parse(options.body).content;
    return previousFetch(url, options);
  };
  const cleanupFrame = await renderEditor('source.html', container, { editingSurface: 'isolated-basic' });
  const frame = container.querySelector('iframe[title="Isolated HTML editing surface"]');
  ok(frame?.getAttribute('sandbox') === 'allow-same-origin', 'basic editor uses a no-script frame');
  const frameRoot = frame.contentDocument.querySelector('#wysiwyg');
  ok(frameRoot && !container.querySelector('#wysiwyg'), 'authored body is in the editing frame');
  ok(!frameRoot.querySelector('object, embed'), 'frame editor retains inactive embedded placeholders');
  ok(!window.__authoredScriptExecuted, 'authored content did not execute in parent');
  container.__nvHtmlEditorContext.setText(frameRoot.querySelector('#editable').firstChild, 'frame edit ');
  container.__nvHtmlEditorContext.setTitle(frameRoot.querySelector('#editable'), 'frame title');
  const count = saves.length;
  const { default: saveFile } = await import('/ToolbarCallbacks/file/saveFile.mjs');
  ok(await saveFile({ graphicalEditor: true, path: 'source.html' }), 'normal toolbar dispatch saves the active frame session');
  ok(saves.length === count + 1, 'frame editor saves once through revision-aware routing');
  const frameExpected = sourceFixture.replace('alpha ', 'frame edit ').replace('id="editable"', 'id="editable" title="frame title"');
  ok(documentSignature(saves.at(-1).content) === documentSignature(frameExpected), 'frame save preserves unrelated source');
  cleanupFrame?.();
  ok(!frame.isConnected, 'frame editor disposal removes the frame');
  const cleanupReopened = await renderEditor('source.html', container, { editingSurface: 'isolated-basic' });
  ok(documentSignature(container.__nvHtmlEditorContext.getHTML()) === documentSignature(frameDiskContent), 'saved frame document reopens with the committed content');
  cleanupReopened?.();
  ok(!errors.length, errors.join('\n'));
  output.textContent = 'PASS: HTML source preservation, transactions, and basic editing-frame save';
} catch (error) {
  output.textContent = 'FAIL: ' + error.stack;
}

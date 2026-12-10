// Nodevision/scripts/r1/inline-image-failure.test.mjs
// Verify failed inline image persistence retains the live editor and its unsaved contents.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

test('inline image save failure leaves the editor open and retryable', async t => {
  const previous = { window:globalThis.window, fetch:globalThis.fetch, alert:globalThis.alert, HTMLCanvasElement:globalThis.HTMLCanvasElement };
  t.after(() => Object.assign(globalThis, previous));
  class Canvas { toDataURL() { return 'data:image/png;base64,AQID'; } }
  globalThis.HTMLCanvasElement = Canvas;
  const canvas = new Canvas(); let cleaned = false, notice = '';
  globalThis.window = { rasterCanvas:canvas, addEventListener() {}, removeEventListener() {} };
  registerHooks({ resolve(specifier, context, next) {
    const result = next(specifier, context);
    if (result.url?.endsWith('/public/panels/workspace.mjs')) return {url:'data:text/javascript,export const rebuildLayoutDividersForContainer=()=>{},createCell=()=>{},loadPanelIntoCell=()=>{},ensureSvgEditingSplit=()=>{},ensureAdjacentPanelCell=()=>{},serializeWorkspace=()=>{},renderLayout=()=>{},replaceWorkspaceWithPanel=()=>{},ensureMidEditorModeLayout=()=>{};', shortCircuit:true};
    if (result.url?.endsWith('/public/panels/createToolbar.mjs')) return {url:'data:text/javascript,export const updateToolbarState=()=>{};', shortCircuit:true};
    return result;
  } });
  const { createCloseInlineImageEditorHandler } = await import('../../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HTMLeditorImplParts/CreateCloseInlineImageEditorHandler.mjs');
  globalThis.fetch = async () => new Response(JSON.stringify({error:'simulated storage failure'}), {status:503, headers:{'content-type':'application/json'}});
  globalThis.alert = text => { notice = text; };
  const session = { editorPath:'linked.png', inlineRasterCanvas:canvas, host:{ contains:item => item === canvas }, editorCleanup:() => { cleaned = true; } };
  const owner = { imageToolsState:{ inlineEditorSession:session } };
  const close = createCloseInlineImageEditorHandler(owner);
  assert.equal(await close(), false);
  assert.equal(owner.imageToolsState.inlineEditorSession, session);
  assert.equal(cleaned, false);
  assert.match(notice, /edits are still open/);
  const { prepareInlineImageEditor } = await import('../../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HTMLeditorImplParts/PrepareInlineImageEditor.mjs');
  const nextImage = {};
  window.NodevisionState = { activeHtmlImageContext:{element:nextImage} };
  owner.wysiwyg = { innerHTML:'original HTML' };
  owner.imageToolsState.closeInlineImageEditor = async () => false;
  const scope = { owner, inlineImageState:{} };
  assert.deepEqual(await prepareInlineImageEditor(scope), {value:undefined});
  assert.equal(owner.imageToolsState.inlineEditorSession, session, 'failed prior editor remains owned when another image is selected');
});

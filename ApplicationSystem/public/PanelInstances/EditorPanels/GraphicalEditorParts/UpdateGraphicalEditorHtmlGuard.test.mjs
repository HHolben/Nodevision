// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditorParts/UpdateGraphicalEditorHtmlGuard.test.mjs
// This module verifies direct graphical replacements cannot silently discard an isolated HTML session.

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
const stubs = {
  './GetGraphicalEditorHost.mjs': 'export const getGraphicalEditorHost = host => host;',
  './CleanupGraphicalEditorAttention.mjs': 'export const cleanupGraphicalEditorAttention = () => {};',
  './LoadModuleMap.mjs': 'export const GraphicalEditorModuleState = {}; export const resolveEditorModule = () => {}; export const shouldShowWordCount = () => false;',
  '/StatusBar.mjs': 'export const setWordCountVisibility = () => {};',
  '/panels/createToolbar.mjs': 'export const updateToolbarState = () => {};',
  './ReadGraphicalLiveContent.mjs': 'export const cleanupEditorHost = () => { globalThis.htmlReplacementCleanup++; }; export const registerGraphicalEditorLiveProvider = () => {};',
  '/ResourceDrop/EditorResourceDrops.mjs': 'export const installUnsupportedResourceDrops = () => {};',
  '/PanelInstances/EditorPanels/GraphicalEditors/EditorFallback.mjs': 'export const renderEditor = () => {};',
  '../../../EditorAttentionState.mjs': 'export const getSnapshot = () => ({}); export const setBusyOperation = () => {}; export const setEditorContext = () => {};'
};
registerHooks({ resolve(specifier, context, next) {
  if (context.parentURL?.endsWith('/UpdateGraphicalEditor.mjs') && stubs[specifier]) return { url: 'data:text/javascript,' + encodeURIComponent(stubs[specifier]), shortCircuit: true };
  return next(specifier, context);
} });
globalThis.htmlReplacementCleanup = 0;
const { updateGraphicalEditor } = await import('./UpdateGraphicalEditor.mjs');
const session = { ownsRevisionSave: true, isDirty: true, isSaving: false };
const host = { dataset: { nvGraphicalEditorPath: 'page.html' }, childElementCount: 1, __nvHtmlEditorContext: session };
await assert.rejects(updateGraphicalEditor('other.html', { host, force: true }), /explicitly discard/);
await assert.rejects(updateGraphicalEditor('page.html', { host, force: true }), /explicitly discard/);
session.isSaving = true;
await assert.rejects(updateGraphicalEditor('other.html', { host, force: true, allowDirtyHtmlReplacement: true }), /save to finish/);
assert.equal(globalThis.htmlReplacementCleanup, 0);
session.isSaving = false;
await updateGraphicalEditor('page.html', { host });
assert.equal(globalThis.htmlReplacementCleanup, 0, 'a same-document no-op does not replace a dirty session');
globalThis.window = { NodevisionState: {} };
await updateGraphicalEditor(null, { host, force: true, allowDirtyHtmlReplacement: true });
assert.equal(globalThis.htmlReplacementCleanup, 1, 'the explicit discard path permits replacement after saves finish');
const wavSession = { isDirty: () => true, isSaving: () => false };
const wavHost = { dataset: { nvGraphicalEditorPath: 'sound.wav' }, childElementCount: 1, querySelector: () => ({ __nvWavApi: wavSession }) };
await assert.rejects(updateGraphicalEditor('other.wav', { host: wavHost, force: true }), /explicitly discard/);
wavSession.isSaving = () => true;
await assert.rejects(updateGraphicalEditor('other.wav', { host: wavHost, force: true, allowDirtyHtmlReplacement: true }), /save to finish/);

// Nodevision/ApplicationSystem/public/panels/toolbarFileContext.test.mjs
// This module verifies per-evaluation file context reuse across changes in active panel and file type.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveToolbarActiveFilePath, isToolbarActiveFileCsv, isToolbarActiveFileHtml, isToolbarActiveFilePdf, canToolbarActiveFileConvertToEpub } from './toolbarFileContext.mjs';

test('resolved paths preserve viewer/editor precedence and refresh on context changes', () => {
  globalThis.window = { location:{origin:'http://localhost'}, currentActiveFilePath:'fallback.mid' };
  globalThis.document = { querySelectorAll: () => [{dataset:{fullPath:'folder',isDirectory:'true'}}] };
  const state = {currentMode:'GraphicalEditing', activeEditorFilePath:'Notebook/a.csv',activeFileViewPath:'Notebook/b.pdf'};
  let path=resolveToolbarActiveFilePath(state);
  assert.equal(path,'a.csv'); assert.equal(isToolbarActiveFileCsv(state,path),true); assert.equal(isToolbarActiveFileHtml(state,path),false);
  state.currentMode='Default'; path=resolveToolbarActiveFilePath(state);
  assert.equal(path,'b.pdf'); assert.equal(isToolbarActiveFilePdf(state,path),true); assert.equal(isToolbarActiveFileCsv(state,path),false);
  state.activeFileViewPath='Notebook/site.html'; path=resolveToolbarActiveFilePath(state);
  assert.equal(isToolbarActiveFileHtml(state,path),true); assert.equal(canToolbarActiveFileConvertToEpub(state,path),true);
  state.activeFileViewPath='Notebook/folder'; path=resolveToolbarActiveFilePath(state);
  assert.equal(canToolbarActiveFileConvertToEpub(state,path),true);
  state.activeFileViewPath='Notebook/song.mid'; path=resolveToolbarActiveFilePath(state);
  assert.equal(canToolbarActiveFileConvertToEpub(state,path),false);
  delete globalThis.window; delete globalThis.document;
});

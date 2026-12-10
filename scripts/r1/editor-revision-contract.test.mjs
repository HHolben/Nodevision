// Nodevision/scripts/r1/editor-revision-contract.test.mjs
// Detect direct persistence bypasses in the explicitly migrated editor entry points.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { parse } = createRequire(import.meta.url)('acorn');

function bypasses(source) {
  const tree = parse(source, {ecmaVersion:'latest', sourceType:'module'}), endpoints = new Set(), legacy = new Set(), findings = [];
  for (const node of tree.body) {
    if (node.type === 'VariableDeclaration') for (const item of node.declarations) {
      if (item.id.type === 'Identifier' && item.init?.type === 'Literal' && item.init.value === '/api/save') endpoints.add(item.id.name);
    }
    if (node.type === 'ImportDeclaration' && node.source.value.endsWith('/FamilyEditorCommon.mjs')) {
      for (const item of node.specifiers) if (['saveText','saveBase64'].includes(item.imported?.name)) legacy.add(item.local.name);
    }
  }
  const walk = node => {
    if (!node || typeof node !== 'object') return;
    if (node.type === 'CallExpression') {
      const call = node.callee;
      if (call.type === 'Identifier' && legacy.has(call.name)) findings.push('unconditional family save');
      const fetchCall = (call.type === 'Identifier' && call.name === 'fetch') || (call.type === 'MemberExpression' && !call.computed && call.property.name === 'fetch');
      const target = node.arguments[0];
      if (fetchCall && ((target?.type === 'Literal' && target.value === '/api/save') || (target?.type === 'Identifier' && endpoints.has(target.name)))) findings.push('direct persistence endpoint');
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) value.forEach(walk); else if (value && typeof value === 'object') walk(value);
    }
  };
  walk(tree); return findings;
}

const base = '../../ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/';
const protectedModules = [
  'FamilyTextSession.mjs', 'FamilyBinarySession.mjs', 'EPUBeditor.mjs', 'EPUBSession.mjs',
  'PHPeditor.mjs', 'PhpEditorCommands.mjs', 'PhpEditorFiles.mjs', 'PhpEditorUI.mjs',
  'MTLeditor.mjs', 'JSONFamilyEditor.mjs', 'TDEditor.mjs',
  '../GraphicalScadEditor.mjs',
  'HTMLeditorComponents/HTMLeditorImplParts/CreateSaveHtmlForPathHandler.mjs',
  'HTMLeditorComponents/HTMLeditorImplParts/CreateCropSelectedImageHandler.mjs',
  'HTMLeditorComponents/HTMLeditorImplParts/PublishHtmlEditorContext.mjs',
  '../../ViewPanels/FileViewers/PDF/PDFOverlayEditorParts/SVG_NS.mjs',
];

test('migrated editor replacement paths cannot directly bypass the revision service', () => {
  for (const file of protectedModules) assert.deepEqual(bypasses(readFileSync(new URL(base + file, import.meta.url), 'utf8')), [], file);
});

test('the audit detects direct endpoint and legacy family helper mutations', () => {
  assert.deepEqual(bypasses('const endpoint="/api/save"; fetch(endpoint,{method:"POST"})'), ['direct persistence endpoint']);
  assert.deepEqual(bypasses('import {saveText as write} from "./FamilyEditorCommon.mjs"; write("file", "bytes")'), ['unconditional family save']);
  assert.deepEqual(bypasses('saveDocumentRevision({path:"new"}, null)'), []);
});

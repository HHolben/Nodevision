// Exercise URL parsing at the boundary between authored references and decoded Notebook names.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveViewerHref } from './ResolveViewerHref.mjs';
import { createFileReference, referenceToApiPath } from '../../../NodevisionReference.mjs';

const origin = 'http://nodevision.test', source = 'notes/deep/source.html';
const resolve = href => resolveViewerHref(href, source, origin);

test('resolves document-relative and absolute Notebook references once', () => {
  assert.equal(resolve('sibling.html').path, 'notes/deep/sibling.html');
  assert.equal(resolve('../child/name%20%23%20%25%20%C3%A9.txt').path, 'notes/child/name # % é.txt');
  assert.equal(resolve('/Notebook/root.html').path, 'root.html');
  assert.equal(resolve('http://nodevision.test/Notebook/root.html#section').hash, 'section');
  assert.equal(resolve('#the%20section').isSameDocumentAnchor, true);
  const path = 'notes/name # %23 é?.txt';
  assert.equal(referenceToApiPath(createFileReference(path)), path);
});

test('rejects external, malformed, traversal and ambiguous encoded separators', () => {
  for (const href of ['https://outside.example/Notebook/x', '//outside.example/x', 'javascript:alert(1)',
    'data:text/html,x', 'file:///etc/passwd', '../../../outside.txt', '/Notebook/../../outside.txt',
    '/Notebook/%2fetc', '/Notebook/%5cetc', '/Notebook/%252e%252e%252fsecret', '/Notebook/%ZZ']) {
    assert.equal(resolve(href), null, href);
  }
});

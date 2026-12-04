// Nodevision/ApplicationSystem/server/middleware/authoredDocumentPolicy.test.mjs
// This test checks response policies for authored documents and ordinary resources.

import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { applyAuthoredDocumentPolicy } from './authoredDocumentPolicy.mjs';

function headersFor(name, type) {
  const headers = new Map([['Content-Security-Policy', ["default-src 'self'"]]]);
  if (type) headers.set('Content-Type', type);
  const response = Object.assign(Object.create(express.response), {
    setHeader(name, value) { headers.set(name, value); }, getHeader(name) { return headers.get(name); },
    removeHeader(name) { headers.delete(name); },
    appendHeader(name, value) { headers.set(name, [...(headers.get(name) || []), value]); }
  });
  applyAuthoredDocumentPolicy(response, name);
  return headers;
}

test('authored executable documents receive an opaque script-enabled sandbox', () => {
  for (const name of ['a.html', 'a.HTM', 'a.shtml', 'a.xhtml', 'a.XHT', 'a.xhtm', 'a.xml', 'a.xsl', 'a.xslt', 'a.rss', 'a.atom', 'a.mathml', 'a.rdf', 'a.kml']) {
    const headers = headersFor(name);
    assert.deepEqual(headers.get('Content-Security-Policy'), ["default-src 'self'", 'sandbox allow-scripts']);
    assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(headers.get('Cache-Control'), 'private, no-store');
  }
});

test('explicit response content type is preserved and determines sandboxing', () => {
  const headers = headersFor('misleading.txt', 'text/html; charset=utf-8');
  assert.equal(headers.get('Content-Type'), 'text/html; charset=utf-8');
  assert.deepEqual(headers.get('Content-Security-Policy'), ["default-src 'self'", 'sandbox allow-scripts']);
});

test('SVG remains no-script and passive resources retain their content policy', () => {
  for (const name of ['image.SVG', 'image.svgz']) {
    const svg = headersFor(name);
    assert.deepEqual(svg.get('Content-Security-Policy'), ["default-src 'self'", 'sandbox allow-same-origin']);
    assert.equal(svg.get('Cache-Control'), 'private, no-store');
  }
  for (const name of ['a.js', 'a.mjs', 'a.css', 'a.png', 'a', 'a.html.txt']) {
    const headers = headersFor(name);
    assert.deepEqual(headers.get('Content-Security-Policy'), ["default-src 'self'"]);
    assert.equal(headers.get('X-Content-Type-Options'), 'nosniff');
    assert.equal(headers.has('Cache-Control'), false);
  }
});

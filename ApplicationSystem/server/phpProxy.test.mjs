// Nodevision/ApplicationSystem/server/phpProxy.test.mjs
// This test verifies that proxied authored responses retain upstream policies and gain a sandbox.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createPhpProxyOptions, protectPhpProxyResponse } from './phpProxy.mjs';

test('PHP HTML and XML responses add an opaque sandbox without replacing upstream CSP', () => {
  for (const type of ['text/html; charset=utf-8', 'application/xhtml+xml', 'application/xml', 'application/rss+xml']) {
    const response = { headers: { 'content-type': type, 'content-security-policy': "default-src 'self'" } };
    protectPhpProxyResponse(response);
    assert.deepEqual(response.headers['content-security-policy'], ["default-src 'self'", 'sandbox allow-scripts']);
    assert.equal(response.headers['x-content-type-options'], 'nosniff');
    assert.equal(response.headers['cache-control'], 'private, no-store');
  }
});

test('proxied SVG is no-script and passive resources keep their CSP', () => {
  const svg = { headers: { 'content-type': 'image/svg+xml' } }; protectPhpProxyResponse(svg);
  assert.equal(svg.headers['content-security-policy'], 'sandbox allow-same-origin');
  const image = { headers: { 'content-type': 'image/png' } }; protectPhpProxyResponse(image);
  assert.equal(image.headers['content-security-policy'], undefined);
  assert.equal(image.headers['x-content-type-options'], 'nosniff');
  assert.equal(createPhpProxyOptions().on.proxyRes, protectPhpProxyResponse);
});

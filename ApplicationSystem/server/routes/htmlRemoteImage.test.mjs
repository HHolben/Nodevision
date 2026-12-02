// Nodevision/ApplicationSystem/server/routes/htmlRemoteImage.test.mjs
// Exercise public-address pinning, redirects and response limits without remote network access.

import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { publicImageAddress, publicImageUrl, readPublicImage } from './htmlRemoteImage.mjs';

test('private and special-use IP addresses and unsafe URLs are rejected', () => {
  for (const address of ['127.0.0.1', '10.0.0.1', '172.16.4.5', '192.168.1.1', '169.254.1.1', '100.64.0.1',
    '192.0.2.1', '198.18.0.1', '::1', '::ffff:127.0.0.1', '2001:db8::1', '2001::1', '2002:c0a8:0101::1']) assert.equal(publicImageAddress(address), false, address);
  for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) assert.equal(publicImageAddress(address), true, address);
  for (const url of ['http://localhost/a', 'http://127.0.0.1/a', 'https://user:pass@example.com/a', 'https://example.com:444/a', 'file:///etc/passwd']) assert.equal(publicImageUrl(url), null, url);
});

function transport(reply, calls) {
  return (url, options, callback) => {
    const req = new EventEmitter();
    req.setTimeout = () => {}; req.destroy = error => req.emit('error', error);
    req.end = () => {
      options.lookup(url.hostname, {}, (_error, address, family) => calls.push({ url: url.href, address, family, headers: options.headers }));
      const response = Readable.from(reply.chunks || []);
      response.statusCode = reply.status || 200; response.headers = reply.headers || { 'content-type': 'image/png' };
      callback(response);
    };
    return req;
  };
}

test('external image requests pin validated DNS addresses and enforce MIME and size', async () => {
  const calls = [], lookup = async () => [{ address: '8.8.8.8', family: 4 }];
  const image = await readPublicImage('https://images.example.com/picture.png', { lookup, request: transport({ chunks: [Buffer.from('abc')] }, calls), maxBytes: 4 });
  assert.equal(image.mime, 'image/png'); assert.equal(image.bytes.toString(), 'abc');
  assert.equal(calls[0].address, '8.8.8.8'); assert.equal(calls[0].headers.Cookie, undefined);
  await assert.rejects(readPublicImage('https://images.example.com/a', { lookup: async () => [{ address: '127.0.0.1', family: 4 }], request: transport({}, []) }), /not public/);
  await assert.rejects(readPublicImage('https://images.example.com/a', { lookup: async () => [{ address: '8.8.8.8', family: 4 }, { address: '10.0.0.1', family: 4 }], request: transport({}, []) }), /not public/);
  await assert.rejects(readPublicImage('https://images.example.com/a', { lookup, request: transport({ headers: { 'content-type': 'text/html' } }, []) }), /not a supported image/);
  await assert.rejects(readPublicImage('https://images.example.com/a', { lookup, request: transport({ chunks: [Buffer.from('12345')] }, []), maxBytes: 4 }), /too large/);
  await assert.rejects(readPublicImage('https://images.example.com/a', { lookup, request: transport({ status: 302, headers: { location: 'http://127.0.0.1/private' } }, []) }), /not permitted/);
  await assert.rejects(readPublicImage('https://images.example.com/a', { lookup, blockedAddresses: ['8.8.8.8'], request: transport({}, []) }), /not public/);
  const controller = new AbortController();
  const pending = readPublicImage('https://images.example.com/a', { lookup: () => new Promise(() => {}), signal: controller.signal });
  controller.abort(); await assert.rejects(pending, /cancelled/);
});

test('redirect bodies are discarded and the total deadline covers all hops', async () => {
  const responses = [], calls = [];
  const request = (url, options, callback) => {
    const req = new EventEmitter(); req.setTimeout = () => {}; req.destroy = error => req.emit('error', error);
    req.end = () => {
      calls.push({ url: url.href, headers: options.headers });
      const response = new Readable({ read() {} }); responses.push(response);
      response.statusCode = 302; response.headers = { location: 'https://next.example.com/a' }; callback(response);
    };
    return req;
  };
  await assert.rejects(readPublicImage('https://first.example.com/a', { lookup: async () => [{ address: '8.8.8.8', family: 4 }], request, redirects: 1 }), /redirect/);
  assert.equal(responses.length, 2); assert.ok(responses.every(response => response.destroyed));
  assert.ok(calls.every(call => !('Cookie' in call.headers) && !('Authorization' in call.headers)));
  await assert.rejects(readPublicImage('https://first.example.com/a', { deadline: Date.now() - 1 }), /timed out/);
});

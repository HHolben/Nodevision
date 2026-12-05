// Nodevision/ApplicationSystem/Instrumentation/storage/ProtectedRecordingApi.test.mjs
// Exercise the actual protected origin and disposable on-disk store without physical devices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { get } from 'node:http';
import { startProtectedInstrumentationServer } from '../ProtectedInstrumentationServer.mjs';
import { encodeWav } from '../../public/PanelInstances/Common/Waveform/Wav/EncodeWav.mjs';

test('protected origin stores bounded revisions and rejects cross-origin requests and stale saves', async () => {
  const directory = await mkdtemp('/tmp/nv-record-api-'); let server;
  try {
    server = await startProtectedInstrumentationServer({ recordingDirectory: directory });
    await new Promise((resolve, reject) => get(server.launchUrl, response => { response.resume(); response.on('end', resolve); }).on('error', reject));
    const endpoint = new URL('recordings', server.url), id = 'a'.repeat(48), file = new URL(`recordings/${id}`, server.url);
    const headers = { 'sec-fetch-site': 'same-origin' }, origin = new URL(server.url).origin;
    assert.equal((await fetch(endpoint)).status, 403);
    assert.equal((await fetch(endpoint, { headers: { ...headers, origin: 'http://attacker.invalid' } })).status, 403);
    assert.deepEqual(await (await fetch(endpoint, { headers })).json(), []);
    const bytes = encodeWav({ sampleRate: 8000, channels: [Float32Array.of(.25, -.5)] });
    const save = (expected, content = bytes) => fetch(file, { method: 'PUT', headers: { ...headers, origin, 'Content-Type': 'application/octet-stream', 'If-Match': expected }, body: content });
    const first = await save('new'); assert.equal(first.status, 200); const revision = (await first.json()).diskRevision;
    assert.equal((await save('new')).status, 409);
    assert.deepEqual(await (await fetch(endpoint, { headers })).json(), [id]);
    const loaded = await fetch(file, { headers }); assert.equal(loaded.headers.get('x-recording-revision'), revision); assert.deepEqual(new Uint8Array(await loaded.arrayBuffer()), new Uint8Array(bytes));
    const second = await save(revision, encodeWav({ sampleRate: 8000, channels: [Float32Array.of(.5)] })); assert.equal(second.status, 200);
    assert.equal((await save(revision)).status, 409);
    assert.equal((await fetch(new URL('recordings/not-an-id', server.url), { headers })).status, 404);
    assert.equal((await fetch(file, { method: 'PUT', headers: { ...headers, 'content-type': 'application/octet-stream', 'if-match': 'new' }, body: bytes })).status, 405);
    assert.equal((await fetch(file, { method: 'PUT', headers: { ...headers, origin, 'content-type': 'text/plain', 'if-match': 'new' }, body: bytes })).status, 405);
  } finally { await server?.close(); await rm(directory, { recursive: true, force: true }); }
});

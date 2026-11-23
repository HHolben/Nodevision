import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchMidiFile, validateMidiHeader, inspectMidiBytes } from './midiFileLoading.mjs';
const valid = Uint8Array.from([77,84,104,100,0,0,0,6,0,0,0,1,1,224]);
test('classifies binary MIDI and common incorrect responses', () => {
  assert.doesNotThrow(() => validateMidiHeader(valid));
  assert.equal(inspectMidiBytes(valid).ascii, 'MThd');
  for (const [bytes, message] of [[[], /empty/], [[77,84], /truncated/], [Array.from(valid.slice(0,10)), /truncated/], [Array.from(new TextEncoder().encode('<html>login')), /HTML or JSON/], [Array.from(new TextEncoder().encode('TVRoZAAAAAY=')), /base64/], [Array.from(new TextEncoder().encode('RIFFxxxxRMID')), /RMID/], [[1,2,3,4], /missing MThd/]]) assert.throws(() => validateMidiHeader(Uint8Array.from(bytes)), message);
});
test('fetch preserves bytes, distinguishes HTTP errors and aborts', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response(valid, { headers: { 'content-type':'audio/midi' } });
    assert.deepEqual(new Uint8Array(await fetchMidiFile('/test.mid')), valid);
    for (const [status, message] of [[404,/not found/],[403,/denied/],[500,/HTTP 500/]]) {
      globalThis.fetch = async () => new Response('', {status});
      await assert.rejects(fetchMidiFile('/test.mid'), message);
    }
    globalThis.fetch = async () => { throw new DOMException('Aborted', 'AbortError'); };
    await assert.rejects(fetchMidiFile('/test.mid'), {name:'AbortError'});
    globalThis.fetch = async () => new Response('<html>login</html>');
    await assert.rejects(fetchMidiFile('/test.mid'), /HTML or JSON/);
  } finally { globalThis.fetch = original; }
});

test('supported SMF variants preserve binary bytes through loading and document parsing', async () => {
  const { parseMidiDocument, serializeMidiDocument } = await import('../PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs');
  const track = [0,0x90,60,70,0,64,80,10,0x80,60,0,0,64,0,0,0xf0,3,0x7d,1,0xf7,0,0xff,0x7f,2,1,2,0,0xff,0x2f,0];
  const empty = [0,0xff,0x2f,0];
  const chunk = data => [77,84,114,107,0,0,0,data.length,...data];
  for (const [format, division, tracks] of [[0,480,[track]],[1,480,[track,empty]],[2,480,[track,empty]],[0,0xe728,[empty]]]) {
    const bytes=Uint8Array.from([77,84,104,100,0,0,0,6,0,format,0,tracks.length,division>>8,division&255,...tracks.flatMap(chunk)]);
    const original=globalThis.fetch;
    try {
      globalThis.fetch=async()=>new Response(bytes);
      const buffer=await fetchMidiFile('/test.mid');
      assert.deepEqual(new Uint8Array(serializeMidiDocument(parseMidiDocument(buffer))),bytes);
    } finally { globalThis.fetch=original; }
  }
});

test('concurrent consumers share a request, isolate bytes and cancel independently', async () => {
  const original = globalThis.fetch;
  let calls = 0, release, requestSignal;
  try {
    globalThis.fetch = (url, options) => {
      calls++; requestSignal = options.signal;
      return new Promise(resolve => { release = () => resolve(new Response(valid)); });
    };
    const firstController = new AbortController();
    const first = fetchMidiFile('/shared.mid', { signal: firstController.signal });
    const second = fetchMidiFile('/shared.mid');
    firstController.abort();
    await assert.rejects(first, { name: 'AbortError' });
    assert.equal(requestSignal.aborted, false);
    release();
    const bytes = await second;
    assert.deepEqual(new Uint8Array(bytes), valid);
    assert.equal(calls, 1);
    const third = fetchMidiFile('/shared.mid');
    release();
    const next = await third;
    new Uint8Array(bytes)[0] = 0;
    assert.deepEqual(new Uint8Array(next), valid);
    assert.equal(calls, 2, 'completed data is not cached');
  } finally { globalThis.fetch = original; }
});

test('forced reload and invalidation do not join older requests', async () => {
  const { invalidatePendingMidiFiles } = await import('./midiFileLoading.mjs');
  const original = globalThis.fetch;
  const releases = [];
  try {
    globalThis.fetch = () => new Promise(resolve => releases.push(value => resolve(new Response(value))));
    const old = fetchMidiFile('/revision.mid');
    const fresh = fetchMidiFile('/revision.mid', { force: true });
    invalidatePendingMidiFiles();
    const afterSave = fetchMidiFile('/revision.mid');
    assert.equal(releases.length, 3);
    for (const release of releases) release(valid);
    const [a, b, c] = await Promise.all([old, fresh, afterSave]);
    assert.notEqual(a, b);
    assert.notEqual(b, c);
    assert.deepEqual(new Uint8Array(c), valid);
  } finally { globalThis.fetch = original; }
});

test('all cancelled consumers abort the request and a failure can be retried', async () => {
  const original = globalThis.fetch;
  let requestSignal, calls = 0;
  try {
    globalThis.fetch = (url, options) => {
      requestSignal = options.signal; calls++;
      return new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true }));
    };
    const a = new AbortController(), b = new AbortController();
    const one = fetchMidiFile('/abort.mid', { signal: a.signal });
    const two = fetchMidiFile('/abort.mid', { signal: b.signal });
    a.abort(); b.abort();
    await Promise.all([assert.rejects(one, { name: 'AbortError' }), assert.rejects(two, { name: 'AbortError' })]);
    assert.equal(requestSignal.aborted, true);
    globalThis.fetch = async () => { calls++; return new Response(valid); };
    assert.deepEqual(new Uint8Array(await fetchMidiFile('/abort.mid')), valid);
    assert.equal(calls, 2);
  } finally { globalThis.fetch = original; }
});

test('successful empty files initialize valid MIDI without accepting failed or truncated responses', async () => {
  const original = globalThis.fetch;
  try {
    const { parseMidiDocument, serializeMidiDocument } = await import('../PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiDocument.mjs');
    for (const extension of ['mid', 'midi']) {
      globalThis.fetch = async () => new Response(new Uint8Array());
      const buffer = await fetchMidiFile(`/empty.${extension}`);
      const doc = parseMidiDocument(buffer);
      assert.equal(doc.format, 0); assert.equal(doc.division, 480); assert.equal(doc.tracks.length, 1); assert.equal(doc.notes.length, 0);
      assert.deepEqual(new Uint8Array(serializeMidiDocument(doc)), new Uint8Array(buffer));
    }
    globalThis.fetch = async () => new Response('', {status: 404});
    await assert.rejects(fetchMidiFile('/missing.mid'), /not found/);
    globalThis.fetch = async () => new Response(new Uint8Array(), {headers: {'content-length':'20'}});
    await assert.rejects(fetchMidiFile('/truncated.mid'), /empty/);
    globalThis.fetch = async () => new Response(new Uint8Array(), {headers: {'content-type':'text/html'}});
    await assert.rejects(fetchMidiFile('/login.mid'), /HTML or JSON/);
    globalThis.fetch = async () => new Response(Uint8Array.of(77, 84));
    await assert.rejects(fetchMidiFile('/bad.mid'), /truncated/);
  } finally { globalThis.fetch = original; }
});

test('concurrent empty loads are isolated and a later saved revision is fetched afresh', async () => {
  const original = globalThis.fetch;
  let release, calls = 0;
  try {
    globalThis.fetch = () => { calls++; return new Promise(resolve => { release = () => resolve(new Response(new Uint8Array())); }); };
    const first = fetchMidiFile('/empty-shared.midi'), second = fetchMidiFile('/empty-shared.midi');
    release();
    const [a, b] = await Promise.all([first, second]);
    assert.equal(calls, 1); assert.notEqual(a, b);
    new Uint8Array(a)[0] = 0;
    assert.equal(new Uint8Array(b)[0], 77);
    globalThis.fetch = async () => { calls++; return new Response(valid); };
    assert.deepEqual(new Uint8Array(await fetchMidiFile('/empty-shared.midi')), valid);
    assert.equal(calls, 2);
  } finally { globalThis.fetch = original; }
});

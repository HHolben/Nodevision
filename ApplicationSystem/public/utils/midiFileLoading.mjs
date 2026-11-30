// Nodevision/ApplicationSystem/public/utils/midiFileLoading.mjs
// This module retrieves MIDI bytes, validates their format, and shares in-flight requests among consumers. It exposes the original response bytes for revision checks while preserving empty-file initialization.
import { createEmptyMidiBytes } from './midiEmptyDocument.mjs';
// Shared binary retrieval and conservative format diagnostics for MIDI consumers.
export function inspectMidiBytes(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const ascii = Array.from(bytes.subarray(0, 4), byte => byte >= 32 && byte <= 126 ? String.fromCharCode(byte) : '.').join('');
  const hex = Array.from(bytes.subarray(0, 16), byte => byte.toString(16).padStart(2, '0')).join(' ');
  return { byteLength: bytes.length, ascii, hex };
}

export function validateMidiHeader(buffer) {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const { ascii } = inspectMidiBytes(bytes);
  if (!bytes.length) throw new Error('The file response is empty.');
  if (ascii === 'RIFF') {
    const type = String.fromCharCode(...bytes.subarray(8, 12));
    if (type === 'RMID') throw new Error('RIFF-wrapped RMID files are not supported; export a Standard MIDI File.');
    throw new Error('This RIFF container is not a supported Standard MIDI File.');
  }
  if (ascii !== 'MThd') {
    if (bytes.length < 4) throw new Error('The MIDI header is truncated.');
    const prefix = new TextDecoder('ascii').decode(bytes.subarray(0, 64)).trimStart().toLowerCase();
    if (prefix.startsWith('<!doctype html') || prefix.startsWith('<html') || prefix.startsWith('{') || prefix.startsWith('[')) throw new Error('The server returned an HTML or JSON response instead of MIDI data.');
    if (prefix.startsWith('tvroza')) throw new Error('The file contains base64 text instead of binary MIDI data.');
    throw new Error('The file is not a Standard MIDI File (missing MThd header).');
  }
  if (bytes.length < 14) throw new Error('The MIDI header is truncated.');
  const size = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(4);
  if (size < 6) throw new Error('The MIDI header length is invalid.');
  if (size > bytes.length - 8) throw new Error('The MIDI header is truncated.');
}

async function readMidiFile(url, { signal, operation } = {}) {
  let response;
  try { response = await fetch(url, { cache: 'no-store', signal }); }
  catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new Error('Network error while retrieving the MIDI file.', { cause: error });
  }
  const metadata = { status: response.status, contentType: response.headers.get('content-type') || '', contentLength: response.headers.get('content-length') || '' };
  operation?.record('headers', metadata);
  if (!response.ok) {
    if (response.status === 404) throw new Error('MIDI file not found (HTTP 404).');
    if (response.status === 401 || response.status === 403) throw new Error(`Access to the MIDI file was denied (HTTP ${response.status}).`);
    throw new Error(`Could not retrieve the MIDI file (HTTP ${response.status}).`);
  }
  let buffer;
  try { buffer = await response.arrayBuffer(); }
  catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new Error('Network error while reading MIDI response bytes.', { cause: error });
  }
  const info = { ...metadata, ...inspectMidiBytes(buffer), decoding: 'response.arrayBuffer' };
  const diagnostics = globalThis.window?.__nvMidiLoadingDiagnostics;
  if (operation) operation.record('response', info);
  else if (diagnostics?.enabled && Array.isArray(diagnostics.records)) diagnostics.records.push({ stage: 'response', time: performance.now(), ...info });
  if (buffer.byteLength === 0 && response.status === 200 && (!metadata.contentLength || Number(metadata.contentLength) === 0)) {
    if (/^\s*(?:text\/html|application\/(?:json|problem\+json))\b/i.test(metadata.contentType)) throw new Error('The server returned an HTML or JSON response instead of MIDI data.');
    operation?.record('empty-file-initialized');
    return { buffer: createEmptyMidiBytes(), source: buffer };
  }
  validateMidiHeader(buffer);
  return { buffer, source: buffer };
}

// Only in-flight requests are shared. No completed response survives to mask
// an external file change or a save, and each consumer receives its own bytes.
const pendingMidiFiles = new Map();

// A save can race a read already in progress. Existing consumers may finish,
// but subsequent consumers must start a fresh request.
export function invalidatePendingMidiFiles() { pendingMidiFiles.clear(); }
globalThis.window?.addEventListener?.('nodevision-file-saved', invalidatePendingMidiFiles);

export function fetchMidiFile(url, { signal, operation, force = false, onSourceBytes } = {}) {
  if (signal?.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  const key = new URL(String(url), globalThis.location?.href || 'http://localhost/').href;
  let entry = !force && pendingMidiFiles.get(key);
  if (!entry) {
    const controller = new AbortController();
    entry = { controller, consumers: 0, settled: false };
    pendingMidiFiles.set(key, entry);
    const current = entry;
    entry.promise = readMidiFile(url, { signal: controller.signal, operation }).finally(() => {
      current.settled = true;
      if (pendingMidiFiles.get(key) === current) pendingMidiFiles.delete(key);
    });
  } else operation?.record('shared-request');
  entry.consumers++;
  return new Promise((resolve, reject) => {
    let finished = false;
    const finish = () => {
      if (finished) return false;
      finished = true;
      signal?.removeEventListener('abort', abort);
      entry.consumers--;
      if (!entry.consumers && !entry.settled) {
        if (pendingMidiFiles.get(key) === entry) pendingMidiFiles.delete(key);
        entry.controller.abort();
      }
      return true;
    };
    const abort = () => { if (finish()) reject(new DOMException('Aborted', 'AbortError')); };
    signal?.addEventListener('abort', abort, { once: true });
    entry.promise.then(result => { if (finish()) { try { onSourceBytes?.(result.source.slice(0)); resolve(result.buffer.slice(0)); } catch (error) { reject(error); } } }, error => { if (finish()) reject(error); });
    if (signal?.aborted) abort();
  });
}

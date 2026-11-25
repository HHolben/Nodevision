// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiInstrumentLibraries.mjs
// This module manages browser-local multisample packages, per-program preferences, and shared decoded audio buffers. It imports only explicitly selected files, validates their manifests, and keeps MIDI documents independent from sound-library configuration.
import { validateSampleManifest, selectSampleZone } from './MidiSampleManifest.mjs';
import { createMidiSampleCache } from './MidiSampleCache.mjs';

const cache = createMidiSampleCache(), listeners = new Set(), status = new Map(), failuresByKey = new Map();
let libraries = [], choices = {}, database = null;
const notify = () => { for (const listener of listeners) listener(); };
const keyFor = (library, path) => `${library.id}:${path}`;
const storedChoices = () => { try { return JSON.parse(localStorage.getItem('nodevision.midi.sampleLibraries') || '{}'); } catch { return {}; } };
function requestResult(request) { return new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); }
// Load the browser-local library catalog before resolving instrument choices.
async function open() {
  if (typeof indexedDB === 'undefined') return;
  const request = indexedDB.open('NodevisionMidiInstrumentLibraries', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('libraries', { keyPath: 'id' });
  database = await requestResult(request);
  libraries = await requestResult(database.transaction('libraries').objectStore('libraries').getAll());
  choices = storedChoices(); notify();
}
const ready = open().catch(error => { status.set(-1, `Library storage unavailable: ${error.message}`); notify(); });
function chosen(program) {
  const library = libraries.find(item => item.id === choices[program]);
  const instrument = library?.manifest.instruments.find(item => item.program === program);
  return library && instrument ? { library, instrument } : null;
}
function put(record) {
  if (!database) throw new Error('Instrument-library storage is unavailable');
  return new Promise((resolve, reject) => {
    const tx = database.transaction('libraries', 'readwrite'); tx.objectStore('libraries').put(record);
    tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('Library import cancelled'));
  });
}
// Expose catalog actions while retaining ownership of storage and listeners here.
export const midiInstrumentLibraries = {
  ready,
  subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  list() { return libraries.map(item => ({ id: item.id, name: item.manifest.name, programs: item.manifest.instruments.map(instrument => instrument.program), license: item.manifest.license, attribution: item.manifest.attribution, format: item.manifest.format, location: 'Browser local storage' })); },
  storageStatus() { return status.get(-1) || ''; },
  choice(program) { return choices[program] || ''; },
  status(program) { const selection = chosen(program); return selection ? (status.get(program) || `Sample library: ${selection.library.manifest.name} (loads on playback)`) : 'Synthesized fallback'; },
  async importFiles(files) {
    await ready;
    const list = [...files]; if (!list.length || list.reduce((size, file) => size + file.size, 0) > 128 * 1024 * 1024) throw new Error('Select an instrument package no larger than 128 MB');
    if (list.some(file => /\.sf2$/i.test(file.name))) throw new Error('SoundFont (.sf2) import is not supported yet; import a multisample manifest with its audio files');
    const manifests = list.filter(file => /\.json$/i.test(file.name));
    if (manifests.length !== 1) throw new Error('Select exactly one multisample manifest and its audio files');
    const manifestFile = manifests[0];
    if (manifestFile.size > 1024 * 1024) throw new Error('Manifest exceeds 1 MB');
    const manifest = validateSampleManifest(JSON.parse(await manifestFile.text()));
    const manifestPath = manifestFile.webkitRelativePath || manifestFile.name;
    const prefix = manifestPath.includes('/') ? manifestPath.slice(0, manifestPath.lastIndexOf('/') + 1) : '';
    const lookup = new Map();
    for (const file of list) {
      const path = file.webkitRelativePath || file.name;
      if (path.startsWith(prefix)) lookup.set(path.slice(prefix.length), file);
    }
    const paths = [...new Set(manifest.instruments.flatMap(instrument => instrument.samples.map(sample => sample.file)))];
    const assets = paths.map(path => { const file = lookup.get(path); if (!file) throw new Error(`Missing sample: ${path}`); return { path, blob: file }; });
    const id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
    const record = { id, manifest, assets }; await put(record); libraries.push(record); notify(); return id;
  },
  async select(program, id) {
    await ready;
    if (!Number.isInteger(program) || program < 0 || program > 127) throw new Error('Invalid MIDI program');
    if (id && !libraries.some(library => library.id === id && library.manifest.instruments.some(instrument => instrument.program === program))) throw new Error('Library does not supply this program');
    const next = { ...choices };
    if (id) next[program] = id; else delete next[program];
    try { localStorage.setItem('nodevision.midi.sampleLibraries', JSON.stringify(next)); } catch { throw new Error('Could not save instrument preference'); }
    choices = next;
    if (id) for (const key of failuresByKey.keys()) if (key.startsWith(`${id}:`)) failuresByKey.delete(key);
    status.delete(program); notify();
  },
  async remove(id) {
    await ready; if (!database) throw new Error('Instrument-library storage is unavailable');
    await new Promise((resolve, reject) => { const tx = database.transaction('libraries', 'readwrite'); tx.objectStore('libraries').delete(id); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
    libraries = libraries.filter(item => item.id !== id); cache.invalidate(`${id}:`);
    for (const key of failuresByKey.keys()) if (key.startsWith(`${id}:`)) failuresByKey.delete(key);
    for (const program of Object.keys(choices)) if (choices[program] === id) { delete choices[program]; status.delete(Number(program)); }
    try { localStorage.setItem('nodevision.midi.sampleLibraries', JSON.stringify(choices)); } catch {} notify();
  },
  async prepare(ctx, requests) {
    await ready;
    const jobs = new Map();
    for (const { program, pitch, velocity } of requests) {
      const selected = chosen(program), zone = selected && selectSampleZone(selected.instrument, pitch, velocity);
      if (!zone) continue;
      const asset = selected.library.assets.find(item => item.path === zone.file), key = keyFor(selected.library, zone.file);
      if (!asset || jobs.has(key)) continue;
      if (failuresByKey.has(key)) { status.set(program, `Sample load failed; synthesized fallback: ${failuresByKey.get(key).message}`); continue; }
      status.set(program, `Loading ${selected.library.manifest.name}…`);
      jobs.set(key, { asset, program, library: selected.library, zones: selected.instrument.samples.filter(item => item.file === zone.file) });
    }
    if (jobs.size) notify();
    const failures = new Map();
    for (const [key, job] of jobs) {
      try {
        const buffer = await cache.load(key, job.asset.blob, ctx);
        if (job.zones.some(zone => zone.loop && zone.loopEnd > buffer.duration)) throw new Error('Loop lies outside decoded audio');
      } catch (error) { failures.set(job.program, error); failuresByKey.set(key, error); }
    }
    for (const { program, library } of jobs.values()) if (chosen(program)?.library.id === library.id) {
      const error = failures.get(program);
      status.set(program, error ? `Sample load failed; synthesized fallback: ${error.message}` : `Sampled: ${library.manifest.name}`);
    }
    if (jobs.size) notify();
  },
  resolve(program, pitch, velocity) {
    const selected = chosen(program), zone = selected && selectSampleZone(selected.instrument, pitch, velocity);
    if (!zone) return null;
    const buffer = cache.get(keyFor(selected.library, zone.file));
    if (!buffer || (zone.loop && zone.loopEnd > buffer.duration)) return null;
    return { zone, buffer, library: selected.library.manifest.name };
  },
  stats: () => cache.stats(),
};

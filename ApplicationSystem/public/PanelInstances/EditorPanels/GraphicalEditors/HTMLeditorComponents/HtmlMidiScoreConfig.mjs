// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlMidiScoreConfig.mjs
// This file validates declarative widget overrides and resolves track references against the current MIDI source. Track fingerprints prevent stale settings from silently applying to a different track after structural source edits.
import { MIDI_INSTRUMENTS } from '../MIDIeditorComponents/MidiInstruments.mjs';

const programs = new Set(MIDI_INSTRUMENTS.map(item => item.programByte));
export function scoreTrackFingerprint(track) {
  let a = 2166136261, b = 0x9e3779b9;
  const value = JSON.stringify(track.events.filter(event => !event.deleted).map(event => [event.tick, event.data]));
  for (let i = 0; i < value.length; i++) { a = Math.imul(a ^ value.charCodeAt(i), 16777619); b = Math.imul(b ^ value.charCodeAt(i), 2246822519); }
  return `${(a >>> 0).toString(16).padStart(8, '0')}${(b >>> 0).toString(16).padStart(8, '0')}`;
}
export function scoreTrackReference(track) { return { index: track.index, fingerprint: scoreTrackFingerprint(track) }; }
export function parseScoreConfig(raw) {
  if (!raw) return { version: 1, lyrics: true, controls: true, tracks: null };
  let value;
  try { value = JSON.parse(raw); } catch { throw Error('Invalid score configuration JSON.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== 1 || typeof value.lyrics !== 'boolean' || typeof value.controls !== 'boolean' || !(value.tracks === null || Array.isArray(value.tracks))) throw Error('Invalid or unsupported score configuration.');
  if (value.tracks) {
    const seen = new Set();
    for (const item of value.tracks) {
      if (!item || !Number.isSafeInteger(item.index) || item.index < 0 || !/^[a-f0-9]{16}$/.test(item.fingerprint) || typeof item.display !== 'boolean' || typeof item.audible !== 'boolean' || !(item.program === null || programs.has(item.program)) || seen.has(item.index)) throw Error('Invalid score track configuration.');
      seen.add(item.index);
    }
  }
  if (value.verses !== undefined && value.verses !== null) {
    if (!Array.isArray(value.verses) || value.verses.some(item => !item || !Number.isSafeInteger(item.index) || item.index < 0 || !/^[a-f0-9]{16}$/.test(item.fingerprint) || !Array.isArray(item.ids) || item.ids.some(id => typeof id !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(id)))) throw Error('Invalid score verse configuration.');
  }
  return value;
}
export function resolveScoreConfig(config, doc, sourceVisibility) {
  const settings = new Map(), warnings = [];
  if (config.tracks) for (const item of config.tracks) {
    const track = doc.tracks[item.index];
    if (!track || scoreTrackFingerprint(track) !== item.fingerprint) { warnings.push(`Track ${item.index + 1} changed or is missing; its override was ignored.`); continue; }
    settings.set(item.index, item);
  }
  const verseSettings = new Map();
  for (const item of config.verses || []) {
    const track = doc.tracks[item.index];
    if (!track || scoreTrackFingerprint(track) !== item.fingerprint) warnings.push(`Track ${item.index + 1} changed; its verse selection was ignored.`);
    else verseSettings.set(track, new Set(item.ids));
  }
  return {
    warnings,
    versesFor: track => verseSettings.get(track) ?? null,
    visible: track => settings.has(track.index) ? settings.get(track.index).display : config.tracks?.length === 0 ? false : sourceVisibility.isVisible(track),
    audible: index => settings.has(index) ? settings.get(index).audible : config.tracks?.length !== 0,
    program: index => settings.get(index)?.program ?? null,
  };
}

// Nodevision/ApplicationSystem/public/ToolbarJSONfiles/installPublishedMidi.mjs
// This file installs and verifies content-addressed score runtimes through authenticated Notebook services. Exact older bundles are retained and unresolved dependencies are reported instead of silently upgraded.
import { getRelativeNotebookReference, toNotebookAssetUrl } from '/utils/notebookPath.mjs';
import { scoreRuntimeDigest, scoreRuntimeReferences, verifyScoreRuntimes } from './publishedMidiIntegrity.mjs';

async function current() {
  const response = await fetch('/api/published-midi-runtime');
  if (!response.ok) throw Error(`Could not prepare score runtime (HTTP ${response.status}).`);
  return response.text();
}
async function read(path) {
  const response = await fetch(toNotebookAssetUrl(path), { cache: 'no-store' });
  if (response.status === 404) return null;
  if (!response.ok) throw Error(`Could not inspect score runtime ${path} (HTTP ${response.status}).`);
  return response.text();
}
async function write(path, content) {
  const response = await fetch('/api/save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path, content, encoding: 'utf8' }) });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success) throw Error(result?.error || `Could not install score runtime ${path}.`);
}
const services = { read, current, write };

export async function installPublishedMidi(sourcePath) {
  const text = await current();
  const path = `NodevisionDependencies/score-${await scoreRuntimeDigest(text)}.mjs`;
  await verifyScoreRuntimes([path], { ...services, current: async () => text });
  return getRelativeNotebookReference({ sourcePath, targetPath: path });
}

export async function verifyPublishedMidi(records, sourcePath) {
  const paths = scoreRuntimeReferences(records, sourcePath);
  if (!paths.length) throw Error('The document has MIDI scores but no identifiable publication runtime.');
  await verifyScoreRuntimes(paths, services);
}

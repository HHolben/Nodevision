// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/NBTEditorComponents/NBTEditorPersistence.mjs
// This module loads graphical NBT documents from their original bytes and saves editor snapshots through shared conditional persistence. It protects confirmed reloads from discarding edits made while a new document is loading.

import { fetchNbtForCodeEditor, gzipNbtBuffer, arrayBufferToBase64 } from '../../CodeEditorParts/TagIdFromName.mjs';
import { parseNBT } from '../../../ViewPanels/FileViewers/ViewNBT/parseNBT.mjs';
import { serializeNBT } from '../../../ViewPanels/FileViewers/ViewNBT/serializeNBT.mjs';
import { applyBlocksToNbt, cloneBlock, extractBlocks } from '../../../ViewPanels/FileViewers/ViewNBT/nbtBlocks.mjs';
import { saveDocumentRevision, sameDocumentPath } from '/utils/documentRevision.mjs';
import { updateToolbarState } from '/panels/createToolbar.mjs';

// The loader hashes the response bytes before decompressing or parsing them.
export async function loadGraphicalNbt(path) {
  const { buffer, gzip, revision } = await fetchNbtForCodeEditor(path);
  return { nbt: parseNBT(buffer), gzip, revision };
}

// A confirmed reload replaces the live state only after loading and checking its owner.
async function reloadGraphicalNbt(editor) {
  const version = editor.editVersion;
  const loaded = await loadGraphicalNbt(editor.filePath);
  const blocks = extractBlocks(loaded.nbt).map(block => cloneBlock(block, { index: block.index, entry: block.entry }));
  if (editor.disposed || editor.editVersion !== version) throw Error('The NBT editor changed while reloading; your edits remain open.');
  editor.nbt = loaded.nbt;
  editor.blocks = blocks;
  editor.wasGzip = loaded.gzip;
  editor.diskRevision = loaded.revision;
  editor.selectedBlock = null;
  editor.renderBlocks();
  editor.dirty = false;
  editor.notifyContext('reloaded');
  editor.setStatus('Reloaded');
}

// Retain the owning revision and edit version across serialization and network requests.
export async function saveGraphicalNbt(editor, path) {
  const version = editor.editVersion;
  const samePath = sameDocumentPath(path, editor.filePath);
  if (samePath && !/^[a-f0-9]{64}$/.test(editor.diskRevision || '')) throw Error('NBT document revision is unavailable; reopen the document before saving.');
  applyBlocksToNbt(editor.nbt, editor.blocks);
  let buffer = serializeNBT(editor.nbt);
  if (editor.wasGzip) {
    if (typeof CompressionStream === 'undefined') throw Error('Gzip compression is unavailable; the NBT document was not saved.');
    buffer = await gzipNbtBuffer(buffer);
  }
  const result = await saveDocumentRevision({ path, ...(samePath ? { sourcePath: editor.filePath } : {}), content: arrayBufferToBase64(buffer), encoding: 'base64', mimeType: 'application/x-nbt' }, samePath ? editor.diskRevision : null, { onReload: samePath ? () => reloadGraphicalNbt(editor) : undefined });
  if (result.savedCopy || result.reloaded || !samePath) return false;
  if (!/^[a-f0-9]{64}$/.test(result.revision || '')) throw Error('Saved revision is unavailable; reopen the document before saving again.');
  editor.diskRevision = result.revision;
  if (editor.disposed || editor.editVersion !== version) return false;
  editor.dirty = false;
  if (window.__nvActiveNBTEditor === editor) {
    window.NodevisionState = window.NodevisionState || {};
    window.NodevisionState.fileIsDirty = false;
    updateToolbarState({ fileIsDirty: false });
    editor.setStatus('Saved');
    editor.notifyContext('saved');
  }
  return true;
}

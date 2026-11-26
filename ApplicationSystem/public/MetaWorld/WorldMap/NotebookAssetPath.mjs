// Nodevision/ApplicationSystem/public/MetaWorld/WorldMap/NotebookAssetPath.mjs
// This module validates portable local Notebook paths used by World Map overlays without granting additional file access.

export function validateNotebookAssetPath(path) {
  if (typeof path !== 'string' || path.length > 2048 || !path.startsWith('/Notebook/') || /[?#\\]/.test(path)) throw Error('Select a local /Notebook/ asset path.');
  let decoded;
  try { decoded = decodeURIComponent(path); } catch { throw Error('Asset path has invalid encoding.'); }
  if (decoded.split('/').some(part => part === '.' || part === '..') || /[\u0000-\u001f\\]/.test(decoded)) throw Error('Asset path contains unsupported segments.');
  return path;
}

// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/paths.mjs
// This module validates portable Notebook-relative persistence names before an adapter accesses the filesystem. It rejects ambiguous components and keeps the established optional Notebook prefix convention.

// The logical path syntax is independent of the host filesystem separator.
export function components(value, { stripNotebookPrefix = true } = {}) {
  if (typeof value !== 'string' || !value || value.includes('\0') || value.includes('\\')) throw Error('Invalid persistence path');
  const parts = value.replace(/^\/+/, '').split('/');
  if (stripNotebookPrefix && parts[0] === 'Notebook') parts.shift();
  if (!parts.length || parts.some(part => !part || part === '.' || part === '..')) throw Error('Invalid persistence path');
  return parts;
}


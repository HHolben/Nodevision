// Nodevision/ApplicationSystem/server/middleware/arduinoSketchGuard.mjs
// This module validates Arduino sketch paths and library names before hardware routes invoke command-line tools.

import fs from 'node:fs/promises';
import path from 'node:path';
import { isWithin, normalizeClientPath } from '../../routes/api/fileSaveRoutes/paths.js';

export function arduinoSketchGuard(notebookDir) {
  return async (req, res, next) => {
    if (req.method !== 'POST') return next();
    const supplied = req.body?.filePath;
    if (typeof supplied !== 'string' || !supplied || supplied.includes('\0')) return res.status(400).json({ error: 'Invalid sketch path' });
    try {
      let relative = normalizeClientPath(supplied);
      if (relative.toLowerCase().startsWith('notebook/')) relative = relative.slice('Notebook/'.length);
      if (!relative.toLowerCase().endsWith('.ino')) throw new Error('Invalid extension');
      const root = path.resolve(notebookDir);
      const target = path.resolve(root, relative);
      if (!isWithin(root, target) || target === root) throw new Error('Outside Notebook');
      let current = root;
      for (const segment of path.relative(root, target).split(path.sep)) {
        current = path.join(current, segment);
        if ((await fs.lstat(current)).isSymbolicLink()) throw new Error('Symbolic link');
      }
      const rootReal = await fs.realpath(root);
      const targetReal = await fs.realpath(target);
      if (!isWithin(rootReal, targetReal) || !(await fs.stat(targetReal)).isFile()) throw new Error('Outside Notebook');
      return next();
    } catch {
      return res.status(403).json({ error: 'Sketch must be an existing non-symlink file inside the Notebook' });
    }
  };
}

// Reject CLI option-shaped library names before the legacy Arduino CLI route receives them.
export function arduinoLibraryNameGuard(req, res, next) {
  if (req.method !== 'POST') return next();
  const name = req.body?.name;
  if (typeof name !== 'string' || !/^[A-Za-z0-9][\w .:+@/-]{0,119}$/.test(name.trim())) {
    return res.status(400).json({ error: 'Invalid Arduino library name' });
  }
  return next();
}

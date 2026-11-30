// Nodevision/ApplicationSystem/server/middleware/notebookSaveGuard.mjs
// This middleware requires an authenticated save request and rejects paths whose existing components resolve outside the Notebook. It checks the same normalized destination used by the save route before the route creates directories or writes data.
import fs from 'node:fs/promises';
import path from 'node:path';
import { resolveNotebookPath } from '../../routes/api/fileSaveRoutes/paths.js';

export function notebookSaveGuard(notebookRoot) {
  return async (req, res, next) => {
    if (!req.identity) return res.status(401).json({ error: 'Authentication required.' });
    const raw = req.body?.path;
    if (typeof raw !== 'string' || !raw || raw.includes('\0')) return res.status(400).json({ error: 'Invalid Notebook path.' });
    try {
      const root = await fs.realpath(notebookRoot);
      const target = resolveNotebookPath({ notebookRoot, relativePath: raw });
      const relative = path.relative(path.resolve(notebookRoot), target);
      if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw Error('Outside Notebook');
      let current = path.resolve(notebookRoot);
      for (const part of relative.split(path.sep)) {
        current = path.join(current, part);
        try {
          const resolved = await fs.realpath(current);
          const inside = path.relative(root, resolved);
          if (inside === '..' || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) throw Error('Outside Notebook');
        } catch (error) {
          if (error.code === 'ENOENT') break;
          throw error;
        }
      }
      return next();
    } catch {
      return res.status(403).json({ error: 'Save path must remain inside the Notebook.' });
    }
  };
}

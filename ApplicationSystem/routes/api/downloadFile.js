// Nodevision/ApplicationSystem/routes/api/downloadFile.js
// This file defines the download File API route handler for the Nodevision server. It validates requests and sends responses for download File operations.

import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServerContext } from '../../shared/serverContext.mjs';
import { requireHardwareEndpointIdentity as requireIdentity } from '../../server/middleware/hardwareEndpointGuard.mjs';
import { requireLanViewPermission } from './lanCooperationRoutes.js';

const BASE_CONTEXT = createServerContext();

export default function createDownloadFileRouter(ctx = BASE_CONTEXT) {
  const router = express.Router();
  const NOTEBOOK_DIR = ctx.notebookDir;

  router.get('/download', requireIdentity, requireLanViewPermission(ctx), async (req, res) => {
    const filePath = req.query.path;
    if (typeof filePath !== 'string' || !filePath || filePath.includes('\\') || filePath.includes('\0') || path.isAbsolute(filePath) || filePath.split('/').some(part => part === '..' || part === '.')) return res.status(400).send('Invalid path');
    try {
      const root = await fs.realpath(NOTEBOOK_DIR), target = await fs.realpath(path.join(root, filePath));
      const relative = path.relative(root, target);
      if (!relative || relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative) || !(await fs.stat(target)).isFile()) return res.status(404).send('File not found');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.download(target, path.basename(filePath), error => {
        if (error && !res.headersSent) res.status(404).send('File not found');
        else if (error) res.destroy(error);
      });
    } catch { return res.status(404).send('File not found'); }
  });

  return router;
}

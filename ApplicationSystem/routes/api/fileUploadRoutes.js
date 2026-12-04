// Nodevision/ApplicationSystem/routes/api/fileUploadRoutes.js
// This module stores uploaded binary files exclusively inside the configured Notebook without replacing existing files.
import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { createServerContext } from '../../shared/serverContext.mjs';

const BASE_CONTEXT = createServerContext();

export default function createFileUploadRouter(ctx = BASE_CONTEXT) {
  const router = express.Router();
  const storage = {
    async _handleFile(req, file, callback) {
      const name = file.originalname;
      if (!name || name === '.' || name === '..' || /[\/\\\x00-\x1f\x7f]/.test(name)) return callback(new Error('Invalid filename'));
      const target = path.join(ctx.notebookDir, name); let handle;
      try {
        handle = await fs.open(target, 'wx');
        await pipeline(file.stream, handle.createWriteStream());
        callback(null, { destination: ctx.notebookDir, filename: name, path: target });
      } catch (error) {
        if (handle) { await handle.close().catch(() => {}); await fs.unlink(target).catch(() => {}); }
        callback(error);
      }
    },
    _removeFile(req, file, callback) { fs.unlink(file.path).then(() => callback(null), callback); }
  };
  const upload = multer({ storage });
  router.post('/upload-binary', upload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    return res.json({ success: true, filename: req.file.filename });
  });
  router.use((error, req, res, next) => {
    if (error.code === 'EEXIST') return res.status(409).json({ error: 'File already exists' });
    return next(error);
  });
  return router;
}

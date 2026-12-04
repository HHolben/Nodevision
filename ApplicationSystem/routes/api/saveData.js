// Nodevision/ApplicationSystem/routes/api/saveData.js
// This file defines the save Data API route handler for the Nodevision server. It validates requests and sends responses for save Data operations.

import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServerContext } from '../../shared/serverContext.mjs';
import { requireHardwareEndpointIdentity as requireIdentity, requireHardwareSameOrigin as requireSameOriginJson } from '../../server/middleware/hardwareEndpointGuard.mjs';
import { rejectIfLanWriteDenied } from './lanCooperationRoutes.js';

const BASE_CONTEXT = createServerContext();

export default function createSaveDataRouter(ctx = BASE_CONTEXT) {
  const router = express.Router();
  const dataDir = ctx.sharedDataDir;

  fs.mkdir(dataDir, { recursive: true }).catch((err) => {
    console.error("Error creating data directory:", err);
  });

  router.post('/files/save-data', requireIdentity, requireSameOriginJson, async (req, res) => {
    if (await rejectIfLanWriteDenied(req, res, ctx)) return;
    try {
      const { filename, content } = req.body;

      if (!filename) {
        return res.status(400).json({ error: "Missing filename" });
      }

      const safeFilename = path.basename(filename);
      const filePath = path.join(dataDir, safeFilename);

      await fs.writeFile(filePath, content, 'utf8');
      res.json({ success: true, saved: safeFilename });
    } catch (err) {
      console.error("save-data error:", err);
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}

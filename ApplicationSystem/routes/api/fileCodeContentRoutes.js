// Nodevision/ApplicationSystem/routes/api/fileCodeContentRoutes.js
// This file defines the file Code Content Routes API route handler for the Nodevision server. It validates requests and sends responses for file Code Content Routes operations.
// routes/api/fileCodeContentRoutes.js
// Read code files with encoding inference.

import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createServerContext } from '../../shared/serverContext.mjs';
import { createHash } from 'node:crypto';

const BASE_CONTEXT = createServerContext();

export default function createFileCodeContentRouter(ctx = BASE_CONTEXT) {
  const router = express.Router();
  const NOTEBOOK_ROOT = ctx.notebookDir;

  function resolveNotebookPath(relativePath) {
    if (!relativePath) throw new Error("Missing path");

    let cleaned = String(relativePath).replace(/^\/+/, '');
    cleaned = path.normalize(cleaned);
    cleaned = cleaned.replace(/\.\.(\/|\\)/g, '');

    const nbPrefix = `Notebook${path.sep}`;
    if (cleaned.startsWith(nbPrefix)) cleaned = cleaned.slice(nbPrefix.length);
    return path.join(NOTEBOOK_ROOT, cleaned);
  }

  function looksBinary(buf) {
    if (!buf || buf.length === 0) return false;
    let suspicious = 0;
    const sampleLen = Math.min(buf.length, 4096);
    for (let i = 0; i < sampleLen; i += 1) {
      const b = buf[i];
      if (b === 0) return true;
      if (b < 7 || (b > 14 && b < 32)) suspicious += 1;
    }
    return suspicious / sampleLen > 0.2;
  }

  function decodeWithDetectedEncoding(buf) {
    if (!buf || buf.length === 0) {
      return { content: "", encoding: "utf8", bom: false, isBinary: false };
    }

    if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
      return {
        content: buf.slice(3).toString("utf8"),
        encoding: "utf8",
        bom: true,
        isBinary: false,
      };
    }

    if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
      return {
        content: buf.slice(2).toString("utf16le"),
        encoding: "utf16le",
        bom: true,
        isBinary: false,
      };
    }
    if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
      const data = Buffer.from(buf.slice(2));
      data.swap16();
      return {
        content: data.toString("utf16le"),
        encoding: "utf16be",
        bom: true,
        isBinary: false,
      };
    }

    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
      return { content: text, encoding: "utf8", bom: false, isBinary: false };
    } catch {
      // fall through
    }

    if (!looksBinary(buf)) {
      return { content: buf.toString("latin1"), encoding: "latin1", bom: false, isBinary: false };
    }

    return {
      content: buf.toString("latin1"),
      encoding: "latin1",
      bom: false,
      isBinary: true,
    };
  }

  router.get('/fileCodeContent', async (req, res) => {
    const relativePath = req.query.path;
    if (!relativePath) return res.status(400).json({ error: 'File path is required' });

    let absolutePath;
    try {
      absolutePath = resolveNotebookPath(relativePath);
    } catch {
      return res.status(400).json({ error: 'Invalid file path' });
    }

    try {
      const buffer = await fs.readFile(absolutePath);
      const decoded = decodeWithDetectedEncoding(buffer);

      res.json({
        content: decoded.content,
        encoding: decoded.encoding,
        bom: decoded.bom,
        isBinary: decoded.isBinary,
        revision: createHash('sha256').update(buffer).digest('hex'),
      });
    } catch (err) {
      if (err?.code === 'ENOENT') {
        return res.status(404).json({ error: 'File not found' });
      }
      if (err?.code === 'EISDIR') {
        return res.status(400).json({ error: 'Path is a directory' });
      }
      console.error('Error reading file:', err);
      res.status(500).json({ error: 'Error reading file' });
    }
  });

  return router;
}

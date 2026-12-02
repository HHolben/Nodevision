// Nodevision/ApplicationSystem/server/routes/htmlImagePreviews.mjs
// Retain short-lived viewer documents at their original Notebook URL under a mandatory sandbox.

import crypto from 'node:crypto';
import { getLanCooperationAccess } from '../../routes/api/lanCooperationRoutes.js';

const maxBytes = 8 * 1024 * 1024, maxTotal = 32 * 1024 * 1024, lifetime = 60 * 60 * 1000;

export function registerHtmlImagePreviews(app, ctx) {
  const entries = new Map(); let total = 0;
  function remove(id) { const entry = entries.get(id); if (entry) { total -= entry.bytes; entries.delete(id); } }
  function prune() { const now = Date.now(); for (const [id, entry] of entries) if (entry.expires <= now) remove(id); }
  function validPath(value) {
    return typeof value === 'string' && value.length <= 4096 && /\.html?$/i.test(value) &&
      !value.includes('\\') && !value.includes('\0') && !value.startsWith('/') && value.split('/').every(part => part && part !== '.' && part !== '..');
  }
  app.post('/api/html-image-previews', async (req, res) => {
    if (!req.identity || !req.cookies?.nodevision_session) return res.status(401).json({ error: 'Authentication required.' });
    try {
      const access = await getLanCooperationAccess(req, ctx, 'view', { touch: false });
      if (!access.ok) return res.status(403).json({ error: 'View permission required.' });
      const { path, html } = req.body || {};
      if (!validPath(path) || typeof html !== 'string') return res.status(400).json({ error: 'Invalid HTML preview.' });
      const bytes = Buffer.byteLength(html);
      prune();
      if (bytes > maxBytes || total + bytes > maxTotal || entries.size >= 128) return res.status(413).json({ error: 'HTML preview limit exceeded.' });
      const id = crypto.randomBytes(24).toString('base64url');
      entries.set(id, { path, html, bytes, session: req.cookies.nodevision_session, expires: Date.now() + lifetime,
        address: String(req.ip || req.socket?.remoteAddress || ''), agent: req.get('user-agent') || '' });
      total += bytes; res.setHeader('Cache-Control', 'no-store');
      return res.json({ id });
    } catch { return res.status(500).json({ error: 'HTML preview could not be prepared.' }); }
  });
  app.delete('/api/html-image-previews/:id', (req, res) => {
    if (!req.identity || !req.cookies?.nodevision_session) return res.sendStatus(401);
    const entry = entries.get(req.params.id);
    if (entry?.session === req.cookies.nodevision_session) remove(req.params.id);
    return res.sendStatus(204);
  });
  app.post('/api/html-image-previews/:id/renew', async (req, res) => {
    if (!req.identity || !req.cookies?.nodevision_session) return res.sendStatus(401);
    try {
      const access = await getLanCooperationAccess(req, ctx, 'view', { touch: false });
      if (!access.ok) return res.sendStatus(403);
      prune(); const entry = entries.get(req.params.id);
      if (!entry || entry.session !== req.cookies.nodevision_session || entry.address !== String(req.ip || req.socket?.remoteAddress || '') ||
          entry.agent !== (req.get('user-agent') || '')) return res.sendStatus(404);
      entry.expires = Date.now() + lifetime; return res.sendStatus(204);
    } catch { return res.sendStatus(500); }
  });
  return function serveHtmlImagePreview(req, res, next) {
    const id = req.query?.__nv_html_preview;
    if (id === undefined) return next();
    prune();
    const entry = typeof id === 'string' ? entries.get(id) : null;
    let requested = '';
    try { requested = decodeURIComponent(req.path.replace(/^\/+/, '')); } catch {}
    if (!entry || !['GET', 'HEAD'].includes(req.method) || entry.path !== requested ||
        entry.session !== req.cookies?.nodevision_session || entry.address !== String(req.ip || req.socket?.remoteAddress || '') ||
        entry.agent !== (req.get('user-agent') || '')) return res.sendStatus(404);
    res.setHeader('Content-Security-Policy', 'sandbox allow-scripts');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    return res.type('html').send(entry.html);
  };
}

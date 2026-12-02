// Nodevision/ApplicationSystem/server/routes/htmlImageTickets.mjs
// Issue short-lived, image-only capabilities for sandboxed document projections.

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getLanCooperationAccess } from '../../routes/api/lanCooperationRoutes.js';
import { publicImageUrl, readPublicImage } from './htmlRemoteImage.mjs';
import { readLocalImage } from './htmlLocalImage.mjs';
import { createResourceLoadLimit } from '../resources/ResourceLoadLimit.mjs';

const types = Object.freeze({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml' });
const maxBytes = 8 * 1024 * 1024, maxTickets = 4096, lifetime = 60 * 60 * 1000;

function inside(root, value) {
  const relative = path.relative(root, value);
  return relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

async function imageFile(root, relative) {
  if (typeof relative !== 'string' || !relative || relative.includes('\0') || relative.includes('\\') || path.isAbsolute(relative)) throw new Error('Invalid image path.');
  const parts = relative.split('/');
  if (parts.some(part => !part || part === '.' || part === '..')) throw new Error('Invalid image path.');
  const mime = types[path.extname(relative).toLowerCase()];
  if (!mime) throw new Error('Unsupported image type.');
  const realRoot = await fs.realpath(root), real = await fs.realpath(path.join(realRoot, ...parts));
  if (!inside(realRoot, real)) throw new Error('Image escapes the Notebook.');
  return { real, realRoot, mime };
}

function matchesImage(bytes, mime) {
  if (mime === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  if (mime === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (mime === 'image/gif') return /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('ascii'));
  if (mime === 'image/webp') return bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP';
  const start = bytes.subarray(0, Math.min(bytes.length, 8192)).toString('utf8').replace(/^\uFEFF/, '');
  return /^(?:\s|<\?xml[^>]*\?>|<!--[\s\S]*?-->|<!doctype\s+svg(?:\s+[^<>[\]]*)?>)*<svg(?:\s|\/?>)/i.test(start);
}

export function registerHtmlImageTicketRoutes(app, ctx, auth, { readRemoteImage = readPublicImage } = {}) {
  const tickets = new Map();
  const deliveryLimit = createResourceLoadLimit();
  function revoke(key, ticket) { tickets.delete(key); for (const controller of ticket.aborters) controller.abort(); }
  function prune() { const now = Date.now(); for (const [key, value] of tickets) if (value.expires <= now) revoke(key, value); }
  const address = req => String(req.ip || req.socket?.remoteAddress || '');
  app.post('/api/html-image-tickets', async (req, res) => {
    if (!req.identity || !req.cookies?.nodevision_session) return res.status(401).json({ error: 'Authentication required.' });
    try {
      const access = await getLanCooperationAccess(req, ctx, 'view', { touch: false });
      if (!access.ok) return res.status(403).json({ error: 'View permission required.' });
      const paths = req.body?.paths;
      if (!Array.isArray(paths) || paths.length > 256 || paths.some(item => typeof item !== 'string' || item.length > 4096)) return res.status(400).json({ error: 'Invalid image paths.' });
      prune();
      if (tickets.size + paths.length > maxTickets) return res.status(429).json({ error: 'Too many image resources.' });
      const group = crypto.randomBytes(24).toString('base64url'), results = [];
      for (const item of paths) {
        try {
          const remote = publicImageUrl(item);
          if (remote && remote.hostname.toLowerCase() === String(req.hostname || '').toLowerCase()) throw new Error('Invalid external host.');
          if (!remote) await imageFile(ctx.notebookDir, item);
          const token = crypto.randomBytes(32).toString('base64url');
          tickets.set(token, { path: item, group, aborters: new Set(), expires: Date.now() + lifetime, session: req.cookies.nodevision_session,
            remote: Boolean(remote), serverHost: String(req.hostname || '').toLowerCase(), serverAddress: String(req.socket?.localAddress || '').replace(/^::ffff:/, ''),
            address: address(req), agent: req.get('user-agent') || '', device: req.get('x-nodevision-lan-device-id') || '' });
          results.push(`/api/html-image-content/${token}`);
        } catch { results.push(null); }
      }
      res.setHeader('Cache-Control', 'no-store'); return res.json({ group, urls: results });
    } catch { return res.status(500).json({ error: 'Image authorization failed.' }); }
  });
  app.delete('/api/html-image-tickets/:group', (req, res) => {
    if (!req.identity || !req.cookies?.nodevision_session) return res.sendStatus(401);
    for (const [key, value] of tickets) if (value.group === req.params.group && value.session === req.cookies.nodevision_session) revoke(key, value);
    return res.sendStatus(204);
  });
  app.post('/api/html-image-tickets/:group/renew', async (req, res) => {
    if (!req.identity || !req.cookies?.nodevision_session) return res.sendStatus(401);
    try {
      const access = await getLanCooperationAccess(req, ctx, 'view', { touch: false });
      if (!access.ok) return res.sendStatus(403);
      prune(); let renewed = 0;
      for (const value of tickets.values()) {
        if (value.group === req.params.group && value.session === req.cookies.nodevision_session && value.address === address(req) && value.agent === (req.get('user-agent') || '')) {
          value.expires = Date.now() + lifetime; renewed++;
        }
      }
      return renewed ? res.sendStatus(204) : res.sendStatus(404);
    } catch { return res.sendStatus(500); }
  });
  app.get('/api/html-image-content/:token', async (req, res) => {
    prune();
    const ticket = tickets.get(req.params.token);
    const destination = req.get('sec-fetch-dest'), mode = req.get('sec-fetch-mode');
    if (!ticket || ticket.address !== address(req) || ticket.agent !== (req.get('user-agent') || '') ||
        (destination && destination !== 'image') || (mode && mode !== 'no-cors')) return res.sendStatus(404);
    try {
      const identity = await auth.authenticateRequest({ cookies: { nodevision_session: ticket.session } });
      if (!identity) return res.sendStatus(404);
      const access = await getLanCooperationAccess({ identity, ip: req.ip, socket: req.socket,
        headers: { 'user-agent': ticket.agent, 'x-nodevision-lan-device-id': ticket.device } }, ctx, 'view', { touch: false });
      if (!access.ok) return res.sendStatus(404);
      let bytes, mime;
      const controller = new AbortController(), abort = () => controller.abort();
      ticket.aborters.add(controller); res.once('close', abort);
      let release;
      try {
        release = await deliveryLimit.acquire(controller.signal);
        if (ticket.remote) {
          ({ bytes, mime } = await readRemoteImage(ticket.path, { forbiddenHosts: [ticket.serverHost], blockedAddresses: [ticket.serverAddress], signal: controller.signal }));
        } else {
          const fileInfo = await imageFile(ctx.notebookDir, ticket.path); mime = fileInfo.mime;
          bytes = await readLocalImage(fileInfo, maxBytes, controller.signal);
        }
      } finally { release?.(); ticket.aborters.delete(controller); res.removeListener('close', abort); }
      if (bytes.length > maxBytes || !matchesImage(bytes, mime)) return res.sendStatus(404);
      if (tickets.get(req.params.token) !== ticket || ticket.expires <= Date.now() ||
          !await auth.authenticateRequest({ cookies: { nodevision_session: ticket.session } })) return res.sendStatus(404);
      const currentAccess = await getLanCooperationAccess({ identity, ip: req.ip, socket: req.socket,
        headers: { 'user-agent': ticket.agent, 'x-nodevision-lan-device-id': ticket.device } }, ctx, 'view', { touch: false });
      if (!currentAccess.ok || tickets.get(req.params.token) !== ticket) return res.sendStatus(404);
      res.setHeader('Content-Type', mime); res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, no-store'); res.setHeader('Referrer-Policy', 'no-referrer');
      if (mime === 'image/svg+xml') res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'unsafe-inline'");
      return res.send(bytes);
    } catch { return res.sendStatus(404); }
  });
}

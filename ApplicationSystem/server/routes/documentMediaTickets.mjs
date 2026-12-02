// Nodevision/ApplicationSystem/server/routes/documentMediaTickets.mjs
// Deliver scoped, authenticated Notebook audio/video with bounded streaming and range requests.

import crypto from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getLanCooperationAccess } from '../../routes/api/lanCooperationRoutes.js';
import { createResourceLoadLimit } from '../resources/ResourceLoadLimit.mjs';

const formats = { '.wav':['audio','audio/wav'], '.mp3':['audio','audio/mpeg'], '.ogg':['audio','audio/ogg'],
  '.oga':['audio','audio/ogg'], '.flac':['audio','audio/flac'], '.m4a':['audio','audio/mp4'],
  '.mp4':['video','video/mp4'], '.webm':['video','video/webm'], '.ogv':['video','video/ogg'],
  '.mid':['midi','audio/midi'], '.midi':['midi','audio/midi'] };
const lifetime = 3600000, maxBytes = 512 * 1024 * 1024;
const address = req => String(req.ip || req.socket?.remoteAddress || '');
function inside(root, file) { const r = path.relative(root, file); return r && r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r); }
async function resolveFile(root, item) {
  if (!item || typeof item.path !== 'string' || !['audio','video','midi'].includes(item.kind) || item.path.length > 4096 ||
      item.path.includes('\\') || item.path.includes('\0') || path.isAbsolute(item.path) || item.path.split('/').some(x => !x || x === '.' || x === '..')) throw Error('Invalid resource.');
  const format = formats[path.extname(item.path).toLowerCase()];
  if (!format || format[0] !== item.kind) throw Error('Unsupported media.');
  const realRoot = await fs.realpath(root), real = await fs.realpath(path.join(realRoot, item.path));
  if (!inside(realRoot, real)) throw Error('Resource escapes Notebook.');
  return { realRoot, real, mime: format[1] };
}
function matches(bytes, mime) {
  if (mime === 'audio/midi') return bytes.toString('ascii',0,4) === 'MThd';
  if (mime === 'audio/wav') return bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WAVE';
  if (mime === 'audio/mpeg') return bytes.toString('ascii',0,3) === 'ID3' || (bytes[0] === 255 && (bytes[1] & 0xe0) === 0xe0);
  if (mime.endsWith('/ogg')) return bytes.toString('ascii',0,4) === 'OggS';
  if (mime === 'audio/flac') return bytes.toString('ascii',0,4) === 'fLaC';
  if (mime.endsWith('/mp4')) return bytes.toString('ascii',4,8) === 'ftyp';
  return mime === 'video/webm' && bytes.subarray(0,4).equals(Buffer.from('1a45dfa3','hex'));
}
function rangeFor(header, size) {
  if (!header) return { start:0, end:size-1, partial:false };
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  let start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  let end = match[2] && match[1] ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start) return null;
  end = Math.min(end, size - 1); return { start, end, partial:true };
}
export function registerDocumentMediaTickets(app, ctx, auth) {
  const tickets = new Map(), limit = createResourceLoadLimit();
  function revoke(key, ticket) { tickets.delete(key); for (const abort of ticket.aborters) abort.abort(); }
  function prune() { for (const [key, ticket] of tickets) if (ticket.expires <= Date.now()) revoke(key, ticket); }
  const access = (req, identity, ticket) => getLanCooperationAccess({ identity, ip:req.ip, socket:req.socket,
    headers:{ 'user-agent':ticket.agent, 'x-nodevision-lan-device-id':ticket.device } }, ctx, 'view', { touch:false });
  app.post('/api/document-media-tickets', async (req,res) => {
    if (!req.identity || !req.cookies?.nodevision_session) return res.sendStatus(401);
    if (!(await getLanCooperationAccess(req,ctx,'view',{touch:false})).ok) return res.sendStatus(403);
    const items=req.body?.resources; if (!Array.isArray(items) || items.length > 128) return res.sendStatus(400);
    prune(); if (tickets.size + items.length > 4096) return res.sendStatus(429);
    const group=crypto.randomBytes(24).toString('base64url'), urls=[];
    for (const item of items) {
      try {
        await resolveFile(ctx.notebookDir,item); const token=crypto.randomBytes(32).toString('base64url');
        tickets.set(token,{ item:{path:item.path,kind:item.kind}, group, session:req.cookies.nodevision_session, address:address(req), agent:req.get('user-agent') || '',
          device:req.get('x-nodevision-lan-device-id') || '', expires:Date.now()+lifetime, aborters:new Set() });
        urls.push(`/api/document-media-content/${token}`);
      } catch { urls.push(null); }
    }
    res.setHeader('Cache-Control','no-store'); return res.json({group,urls});
  });
  app.delete('/api/document-media-tickets/:group', (req,res) => {
    if (!req.identity || !req.cookies?.nodevision_session) return res.sendStatus(401);
    for (const [key,ticket] of tickets) if (ticket.group===req.params.group && ticket.session===req.cookies.nodevision_session) revoke(key,ticket);
    return res.sendStatus(204);
  });
  app.post('/api/document-media-tickets/:group/renew', async (req,res) => {
    if (!req.identity || !req.cookies?.nodevision_session) return res.sendStatus(401);
    if (!(await getLanCooperationAccess(req,ctx,'view',{touch:false})).ok) return res.sendStatus(403);
    prune(); let count=0;
    for (const ticket of tickets.values()) if (ticket.group===req.params.group && ticket.session===req.cookies.nodevision_session && ticket.address===address(req) && ticket.agent===(req.get('user-agent')||'')) {ticket.expires=Date.now()+lifetime; count++;}
    return res.sendStatus(count ? 204 : 404);
  });
  app.get('/api/document-media-content/:token', async (req,res) => {
    prune(); const ticket=tickets.get(req.params.token), dest=req.get('sec-fetch-dest'), mode=req.get('sec-fetch-mode');
    const validDestination=ticket?.item.kind==='midi' ? (!dest || dest==='empty') && (!mode || mode==='cors' || mode==='same-origin') :
      (!dest || dest===ticket?.item.kind) && (!mode || mode==='no-cors');
    if (!ticket || ticket.address!==address(req) || ticket.agent!==(req.get('user-agent')||'') || !validDestination) return res.sendStatus(404);
    const controller=new AbortController(), close=()=>controller.abort(); ticket.aborters.add(controller);res.once('close',close);
    let file, release, timer;
    try {
      const identity=await auth.authenticateRequest({cookies:{nodevision_session:ticket.session}});
      if (!identity || !(await access(req,identity,ticket)).ok) return res.sendStatus(404);
      release=await limit.acquire(controller.signal);
      const info=await resolveFile(ctx.notebookDir,ticket.item);
      file=await fs.open(info.real,constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
      if (process.platform==='linux' && !inside(info.realRoot,await fs.realpath(`/proc/self/fd/${file.fd}`))) throw Error('Resource escapes Notebook.');
      const stat=await file.stat(), sizeLimit=ticket.item.kind==='midi' ? 32*1024*1024 : maxBytes;
      if (!stat.isFile() || stat.size<12 || stat.size>sizeLimit) throw Error('Invalid media size.');
      const header=Buffer.alloc(16), first=await file.read(header,0,Math.min(16,stat.size),0);
      if (!matches(header.subarray(0,first.bytesRead),info.mime)) throw Error('Invalid media content.');
      const range=rangeFor(req.get('range'),stat.size);
      if (!range) {res.setHeader('Content-Range',`bytes */${stat.size}`);return res.sendStatus(416);}
      if (controller.signal.aborted || tickets.get(req.params.token)!==ticket || !await auth.authenticateRequest({cookies:{nodevision_session:ticket.session}}) || !(await access(req,identity,ticket)).ok) return res.sendStatus(404);
      res.status(range.partial?206:200);res.setHeader('Content-Type',info.mime);res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','private, no-store');
      res.setHeader('Accept-Ranges','bytes');res.setHeader('Content-Length',range.end-range.start+1);res.setHeader('Referrer-Policy','no-referrer');
      if (range.partial) res.setHeader('Content-Range',`bytes ${range.start}-${range.end}/${stat.size}`);
      const stream=createReadStream(null,{fd:file.fd,autoClose:false,start:range.start,end:range.end});
      const abort=()=>{stream.destroy();res.destroy();};controller.signal.addEventListener('abort',abort,{once:true});
      timer=setInterval(async()=>{try {if (ticket.expires<=Date.now() || tickets.get(req.params.token)!==ticket || !await auth.authenticateRequest({cookies:{nodevision_session:ticket.session}}) || !(await access(req,identity,ticket)).ok) controller.abort();}catch{controller.abort();}},5000);
      await new Promise((resolve,reject)=>{stream.on('error',reject);stream.on('end',resolve);stream.on('close',resolve);stream.pipe(res);});
      controller.signal.removeEventListener('abort',abort);
    } catch { if (!res.headersSent) res.sendStatus(404); else res.destroy(); }
    finally {clearInterval(timer);release?.();ticket.aborters.delete(controller);res.removeListener('close',close);await file?.close().catch(()=>{});}
  });
}

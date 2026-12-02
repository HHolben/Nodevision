// Nodevision/scripts/html-image-browser-acceptance.mjs
// Run the production viewer, isolated editor and save route against a disposable Notebook in Chromium.

import express from 'express';
import cookieParser from 'cookie-parser';
import WebSocket from 'ws';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerHtmlImageTicketRoutes } from '../ApplicationSystem/server/routes/htmlImageTickets.mjs';
import { registerHtmlImagePreviews } from '../ApplicationSystem/server/routes/htmlImagePreviews.mjs';
import { requireAuthentication } from '../ApplicationSystem/server/middleware/authIdentity.mjs';
import { requireLanViewPermission } from '../ApplicationSystem/routes/api/lanCooperationRoutes.js';
import { notebookSaveGuard } from '../ApplicationSystem/server/middleware/notebookSaveGuard.mjs';
import { createSaveHandler } from '../ApplicationSystem/routes/api/fileSaveRoutes/saveHandler.mjs';
import { applySvgDocumentPolicy } from '../ApplicationSystem/server/middleware/svgDocumentPolicy.mjs';
import { writeHtmlImageFixture } from './html-image-browser-fixture.mjs';

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = await mkdtemp(path.join(os.tmpdir(), 'nv-html-image-browser-'));
const ctx = { notebookDir: path.join(root, 'Notebook'), userSettingsDir: path.join(root, 'Settings') };
const lanOrigin = process.env.NV_HTML_TEST_LAN === '1';
const realExternal = process.env.NV_HTML_TEST_REAL_EXTERNAL === '1';
let server, browser, socket;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

try {
  await mkdir(ctx.notebookDir); await mkdir(ctx.userSettingsDir);
  const externalUrl = realExternal ? 'https://www.w3.org/Icons/w3c_48x48.png' : 'https://images.example.test/image.png';
  const fixture = await writeHtmlImageFixture(ctx.notebookDir, { externalUrl }), requests = [];
  const app = express(); app.use(express.json({ limit: '20mb' }), cookieParser());
  app.use((req, res, next) => {
    if (req.cookies.nodevision_session === 'acceptance-session') req.identity = { id: 'fixture', role: 'admin' };
    res.on('finish', () => {
      if (/^\/(?:api\/html-image|Notebook)/.test(req.originalUrl)) requests.push({ path: req.path.replace(/\/[A-Za-z0-9_-]{24,}(?=\/|$)/g, '/[capability]'), method: req.method, status: res.statusCode, cookie: Boolean(req.cookies.nodevision_session), destination: req.get('sec-fetch-dest') || null });
    });
    next();
  });
  const preview = registerHtmlImagePreviews(app, ctx);
  const auth = { authenticateRequest: async req => req.cookies?.nodevision_session === 'acceptance-session' ? { id: 'fixture', role: 'admin' } : null };
  const externalOptions = realExternal ? {} : { readRemoteImage: async url => { if (url !== externalUrl) throw new Error('Unexpected external URL.'); return { bytes: fixture.png, mime: 'image/png' }; } };
  registerHtmlImageTicketRoutes(app, ctx, auth, externalOptions);
  app.post('/api/save', notebookSaveGuard(ctx.notebookDir), createSaveHandler(ctx));
  app.get('/', (_req, res) => {
    res.cookie('nodevision_session', 'acceptance-session', { httpOnly: true, sameSite: 'lax', path: '/' });
    res.type('html').send('<!doctype html><div id="viewer" style="width:800px;height:400px"></div><div id="editor" style="width:800px;height:500px"></div><script type="module" src="/__nv/image-test.mjs"></script>');
  });
  app.get('/__nv/image-test.mjs', (_req, res) => res.sendFile(path.join(repository, 'scripts/html-image-browser-page.mjs')));
  app.use('/Notebook', requireAuthentication, requireLanViewPermission(ctx), preview, express.static(ctx.notebookDir, { setHeaders: applySvgDocumentPolicy }));
  app.use(express.static(path.join(repository, 'ApplicationSystem/public')));
  server = await new Promise((resolve, reject) => { const instance = app.listen(0, '127.0.0.1', () => resolve(instance)); instance.once('error', reject); });
  const profile = path.join(root, 'chromium');
  browser = spawn(process.env.NV_CHROMIUM || '/usr/bin/chromium', ['--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage', '--no-proxy-server', '--host-resolver-rules=MAP nodevision.test 127.0.0.1', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  let port;
  for (let i = 0; i < 100; i++) { try { port = Number((await readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]); break; } catch { await sleep(100); } }
  if (!port) throw new Error('Chromium did not start its debugging endpoint.');
  const targets = await fetch(`http://127.0.0.1:${port}/json/list`).then(response => response.json());
  socket = new WebSocket(targets.find(target => target.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  let sequence = 0; const pending = new Map();
  const cdp = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  socket.on('message', data => {
    const message = JSON.parse(data);
    if (message.method === 'Fetch.requestPaused') {
      void cdp('Fetch.fulfillRequest', { requestId: message.params.requestId, responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'image/png' }], body: fixture.png.toString('base64') });
      return;
    }
    if (!message.id || !pending.has(message.id)) return;
    const pair = pending.get(message.id); pending.delete(message.id); message.error ? pair.reject(Error(message.error.message)) : pair.resolve(message.result);
  });
  await cdp('Page.enable'); await cdp('Runtime.enable');
  await cdp('Fetch.enable', { patterns: [{ urlPattern: 'https://images.example.test/*' }] });
  await cdp('Page.navigate', { url: `http://${lanOrigin ? 'nodevision.test' : '127.0.0.1'}:${server.address().port}/` });
  let result, editorCaptured = false;
  for (let i = 0; i < 600; i++) {
    const evaluated = await cdp('Runtime.evaluate', { expression: 'JSON.stringify(window.__nvImageAcceptance || {})', returnByValue: true });
    result = JSON.parse(evaluated.result.value || '{}');
    if (result.phase === 'editor-visible' && !editorCaptured) {
      const screenshot = await cdp('Page.captureScreenshot', { format: 'png' });
      await writeFile(`/tmp/nodevision-html-editor-acceptance${lanOrigin ? '-lan' : ''}.png`, Buffer.from(screenshot.data, 'base64'));
      editorCaptured = true;
      await cdp('Runtime.evaluate', { expression: 'window.__nvEditorCaptured = true' });
    }
    if (result.done) break;
    await sleep(100);
  }
  if (!result?.done || result.error) throw new Error(result?.error ? `${result.error}\nEditor status: ${result.editorStatus || '(none)'}` : `Browser acceptance timed out in ${result?.phase || 'initialization'}.`);
  const screenshot = await cdp('Page.captureScreenshot', { format: 'png' });
  const screenshotPath = `/tmp/nodevision-html-image-acceptance${lanOrigin ? '-lan' : ''}.png`; await writeFile(screenshotPath, Buffer.from(screenshot.data, 'base64'));
  await cdp('Runtime.evaluate', { expression: 'window.__nvImageCleanup()' }); await sleep(200);
  const disk = await readFile(path.join(ctx.notebookDir, 'notes/deep/page.html'), 'utf8');
  if (!disk.includes('Inserted image') || disk.includes('/api/html-image-content/')) throw new Error('The production save route did not preserve canonical image references.');
  console.log(JSON.stringify({ ok: true, browser: await cdp('Browser.getVersion'), result, requests, screenshotPath,
    editorScreenshotPath: `/tmp/nodevision-html-editor-acceptance${lanOrigin ? '-lan' : ''}.png`, externalFetch: realExternal ? 'Live public W3C PNG without application credentials.' : 'Stubbed public response; SSRF checks are covered by deterministic tests.' }, null, 2));
} finally {
  socket?.close();
  if (browser && browser.exitCode === null) {
    const stopped = new Promise(resolve => browser.once('exit', resolve));
    browser.kill('SIGTERM'); await Promise.race([stopped, sleep(5000)]);
    if (browser.exitCode === null && browser.signalCode === null) { browser.kill('SIGKILL'); await Promise.race([stopped, sleep(2000)]); }
  }
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

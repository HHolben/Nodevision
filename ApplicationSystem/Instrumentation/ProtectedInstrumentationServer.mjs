// Nodevision/ApplicationSystem/Instrumentation/ProtectedInstrumentationServer.mjs
// This module serves a fixed in-memory instrumentation application on a fresh loopback origin.

import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const here = new URL('./client/', import.meta.url);
const policy = "default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; media-src blob:; connect-src CONNECT; worker-src 'none'; frame-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'";

export async function startProtectedInstrumentationServer({ generatedMediaProbe = false, allowMicrophone = false, prebuilt = false, port = 0, clock = Date.now, recordingDirectory, fakeUsbTmcOsWorker = false, testOnlyPortAudioFixture = false, privateBootstrap = false } = {}) {
  if (typeof privateBootstrap !== 'boolean') throw TypeError('Invalid private bootstrap configuration.');
  const launchToken = randomBytes(32).toString('hex'), sessionToken = randomBytes(32).toString('hex');
  const launchPath = `/launch/${launchToken}`, base = `/session/${sessionToken}/`;
  let launched = false, documentOpened = false, privateLaunch = false;
  let recordingApi;
  const fakeBroker = fakeUsbTmcOsWorker ? (await import('./FakeUsbTmcBroker.mjs')).createFakeUsbTmcBroker(base) : null;
  if (recordingDirectory !== undefined) {
    const module = await import(prebuilt ? './storage/ProtectedRecordingStore.bundle.mjs' : './storage/ProtectedRecordingStore.mjs');
    const { createProtectedRecordingApi } = await import('./storage/ProtectedRecordingApi.mjs');
    recordingApi = createProtectedRecordingApi(await module.createProtectedRecordingStore({ directory: recordingDirectory }), base);
  }
  if (prebuilt && generatedMediaProbe) throw Error('Generated media probes are unavailable in the installed release.');
  if (prebuilt && testOnlyPortAudioFixture) throw Error('Test-only PortAudio fixture is unavailable in the installed release.');
  const build = prebuilt ? null : (await import('esbuild')).build;
  const application = prebuilt ? await readFile(new URL('app.bundle.js', here)) : (await build({ entryPoints: [fileURLToPath(new URL('entry.mjs', here))], bundle: true, write: false,
    platform: 'browser', format: 'esm', target: 'chrome110', sourcemap: false, logLevel: 'silent',
    plugins: testOnlyPortAudioFixture ? [{ name: 'injected-simulated-portaudio', setup(b) { b.onResolve({ filter: /^\.\/PortAudioSurfaceProvider\.mjs$/ }, () => ({ path: fileURLToPath(new URL('./test/InjectedPortAudioSurface.mjs', import.meta.url)) })); } }] : [] })).outputFiles[0].contents;
  let index = await readFile(new URL('index.html', here));
  if (fakeBroker) index = Buffer.from(index.toString('utf8').replace('</head>', '<meta name="nodevision-fake-usbtmc-os-worker" content="enabled"></head>'));
  const assets = new Map([
    [base, { type: 'text/html; charset=utf-8', body: index }],
    [`${base}app.js`, { type: 'text/javascript; charset=utf-8', body: application }],
    [`${base}app.css`, { type: 'text/css; charset=utf-8', body: await readFile(new URL('app.css', here)) }]
  ]);
  assets.set(`${base}MicrophonePcmWorklet.js`, { type: 'text/javascript; charset=utf-8', body: await readFile(new URL('../public/DeviceManagement/MicrophonePcmWorklet.js', import.meta.url)) });
  if (generatedMediaProbe) {
    const probe = await build({ entryPoints: [fileURLToPath(new URL('./test/GeneratedMediaProbe.mjs', import.meta.url))], bundle: true, write: false,
      platform: 'browser', format: 'esm', target: 'chrome110', sourcemap: false, logLevel: 'silent' });
    assets.set(`${base}generated-probe.js`, { type: 'text/javascript; charset=utf-8', body: probe.outputFiles[0].contents });
    assets.set(`${base}generated-channel-probe.js`, { type: 'text/javascript; charset=utf-8', body: await readFile(new URL('./test/GeneratedChannelProbe.js', import.meta.url)) });
  }
  const launchDeadline = clock() + 30000;
  const server = http.createServer((req, res) => {
    const headers = { 'Content-Security-Policy': policy.replace('CONNECT', recordingApi || fakeBroker ? "'self'" : "'none'"), 'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin', 'Origin-Agent-Cluster': '?1', 'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': `microphone=${allowMicrophone ? '(self)' : '()'}, camera=(), geolocation=(), display-capture=()` };
    for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
    const address = server.address();
    const site = req.headers['sec-fetch-site'];
    const host = `127.0.0.1:${address.port}`, origin = req.headers.origin;
    // Chromium labels navigation from the private file bootstrap and its 303
    // redirect as cross-site. Permit only the one-use secret launch and its
    // first document navigation; APIs, assets and subsequent documents still
    // require the usual same-origin metadata.
    const privateNavigation = privateBootstrap && site === 'cross-site' && !origin && req.method === 'GET' &&
      req.headers['sec-fetch-mode'] === 'navigate' && req.headers['sec-fetch-dest'] === 'document' &&
      ((!launched && req.url === launchPath) || (privateLaunch && launched && !documentOpened && req.url === base));
    if (req.headers.host !== host || (origin && origin !== `http://${host}`) || (site && !['none', 'same-origin'].includes(site) && !privateNavigation)) return res.writeHead(403).end();
    if (req.url === launchPath) {
      if (req.method !== 'GET') return res.writeHead(404).end();
      if (launched || clock() >= launchDeadline) return res.writeHead(410).end();
      if (req.headers['sec-fetch-mode'] && req.headers['sec-fetch-mode'] !== 'navigate') return res.writeHead(403).end();
      launched = true; privateLaunch = privateNavigation; res.setHeader('Location', base); return res.writeHead(303).end();
    }
    if (!launched) return res.writeHead(403).end();
    if (fakeBroker && req.url.startsWith(`${base}fake-usbtmc/`)) { fakeBroker.handle(req, res).catch(() => { if (!res.destroyed) res.writeHead(500).end(); }); return; }
    if (recordingApi && (req.url === `${base}recordings` || req.url.startsWith(`${base}recordings/`))) { recordingApi(req, res).catch(() => { if (!res.destroyed) res.writeHead(500).end(); }); return; }
    const asset = assets.get(req.url);
    if (!['GET', 'HEAD'].includes(req.method) || !asset) return res.writeHead(404).end();
    if (req.url === base && req.method === 'GET' && req.headers['sec-fetch-mode'] === 'navigate') {
      if (documentOpened) return res.writeHead(410).end();
      documentOpened = true;
    }
    res.setHeader('Content-Type', asset.type); res.setHeader('Content-Length', asset.body.byteLength);
    return res.writeHead(200).end(req.method === 'HEAD' ? undefined : asset.body);
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', resolve); });
  return Object.freeze({ url: `http://127.0.0.1:${server.address().port}${base}`, launchUrl: `http://127.0.0.1:${server.address().port}${launchPath}`,
    async close() { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await fakeBroker?.close(); } });
}

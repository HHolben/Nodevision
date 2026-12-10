// Nodevision/scripts/test-raster-large-browser.mjs
// This script runs a disposable authenticated production large-image geometry check in Chromium.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-raster-large-')); process.env.NODEVISION_ROOT = temp;
let server, browser;
try {
await fs.mkdir(path.join(temp, 'Notebook'), { recursive: true });
const fixtureResult = spawnSync('convert', ['-size','2400x1600','xc:#ee2211','-fill','#1122ee','-draw','rectangle 1300,700 1400,800',path.join(temp,'Notebook','large.png')], {encoding:'utf8'});
if (fixtureResult.status !== 0) throw Error(fixtureResult.stderr);
const { default: createApp } = await import('../ApplicationSystem/server.mjs');
const app = await createApp({ runtimeRoot: temp, applicationSystemRoot: path.join(repo, 'ApplicationSystem'), nodeModulesDir: path.join(repo, 'ApplicationSystem/node_modules'), host: '127.0.0.1', port: 0 });
server = http.createServer(app);
await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
browser = spawn('chromium', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--window-size=1200,900', ...(process.env.NV_RASTER_DEVICE_SCALE_FACTOR ? [`--force-device-scale-factor=${process.env.NV_RASTER_DEVICE_SCALE_FACTOR}`] : []), '--remote-debugging-pipe', `--user-data-dir=${path.join(temp, 'browser')}`, 'about:blank'], { detached:true, stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
browser.stderr.on('data', data => process.stderr.write(data));
  let sequence = 0, buffer = ''; const pending = new Map();
  browser.stdio[4].on('data', data => {
    buffer += data.toString(); let end;
    while ((end = buffer.indexOf('\0')) >= 0) {
      const message = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
      const entry = pending.get(message.id);
      if (!entry) { if (message.method === 'Runtime.consoleAPICalled' && message.params?.args?.[0]?.value === 'RASTER_CHECK') console.log('RASTER_CHECK', message.params.args[1]?.value); continue; }
      pending.delete(message.id); message.error ? entry.reject(Error(message.error.message)) : entry.resolve(message.result);
    }
  });
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => { pending.delete(id); reject(Error(`${method} timed out`)); }, params.awaitPromise ? 90000 : 20000);
    timer.unref(); pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
    browser.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
  });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page');
  console.log('RASTER_STAGE target', target?.targetId);
  const { sessionId } = await call('Target.attachToTarget', { targetId: target.targetId, flatten: true });
  await call('Runtime.enable', {}, sessionId);
  console.log('RASTER_STAGE attached');
  await call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` }, sessionId);
  for (let i = 0; i < 200; i++) { const result = await call('Runtime.evaluate', { expression: "location.origin !== 'null' && document.readyState === 'complete'", returnByValue: true }, sessionId); if (result.result?.value) break; await new Promise(resolve => setTimeout(resolve, 50)); }
  const expression = await fs.readFile(new URL('./raster-large-browser.mjs', import.meta.url), 'utf8');
  console.log('RASTER_STAGE evaluate');
  if (process.env.NV_RASTER_VISUAL_PREFIX) await call('Runtime.evaluate', { expression:'window.__nvRasterVisualCapture = true' }, sessionId);
  const evaluation = call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId); evaluation.catch(() => {});
  if (process.env.NV_RASTER_VISUAL_PREFIX) for (const phase of ['rectangle', 'ellipse', 'lasso']) {
    let ready = false;
    for (let i = 0; i < 400 && !ready; i++) { const state = await call('Runtime.evaluate', { expression:`window.__nvRasterVisualPhase === ${JSON.stringify(phase)}`, returnByValue:true }, sessionId); ready = Boolean(state.result?.value); if (!ready) await new Promise(resolve => setTimeout(resolve, 50)); }
    if (!ready) throw Error(`Raster ${phase} visual capture timed out`);
    const shot = await call('Page.captureScreenshot', {}, sessionId); await fs.writeFile(`${process.env.NV_RASTER_VISUAL_PREFIX}-${phase}.png`, Buffer.from(shot.data, 'base64'));
    await call('Runtime.evaluate', { expression:'window.__nvRasterVisualResume()' }, sessionId);
  }
  const result = await Promise.race([evaluation, new Promise((_, reject) => { const timer = setTimeout(() => reject(Error('Raster browser check timed out')), 90000); timer.unref(); })]);
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  const screenshot = await call('Page.captureScreenshot', {}, sessionId);
  await fs.writeFile(process.env.NV_RASTER_SCREENSHOT || path.join(temp, 'nodevision-raster-large.png'), Buffer.from(screenshot.data, 'base64'));
  console.log('NV_RASTER_LARGE_BROWSER ' + JSON.stringify(result.result.value));
} finally {
  if (browser?.pid) { try { process.kill(-browser.pid, 'SIGKILL'); } catch {} }
  server?.closeAllConnections();
  if (server?.listening) await Promise.race([new Promise(resolve => server.close(resolve)), new Promise(resolve => setTimeout(resolve, 2000))]);
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

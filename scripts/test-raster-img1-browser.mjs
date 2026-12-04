// Nodevision/scripts/test-raster-img1-browser.mjs
// This script runs disposable authenticated production PNG and JPEG selection checks in Chromium.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = await fs.mkdtemp('/tmp/nv-raster-img1-'); process.env.NODEVISION_ROOT = temp;
let server, browser;
try {
await fs.mkdir(path.join(temp, 'Notebook'), { recursive: true });
for (const name of ['fixture.png','fixture.jpg','pixel.png']) {
  const result = spawnSync('convert', ['-size',name==='pixel.png'?'32x32':'80x60','xc:#ee2211','-fill','#1122ee','-draw','rectangle 8,8 11,11',path.join(temp,'Notebook',name)], {encoding:'utf8'});
  if (result.status !== 0) throw Error(result.stderr);
}
const gltf=Buffer.from(JSON.stringify({asset:{version:'2.0'},scenes:[{nodes:[]}],scene:0}));const padded=Buffer.alloc(Math.ceil(gltf.length/4)*4,0x20);gltf.copy(padded);const glb=Buffer.alloc(20+padded.length);glb.writeUInt32LE(0x46546c67,0);glb.writeUInt32LE(2,4);glb.writeUInt32LE(glb.length,8);glb.writeUInt32LE(padded.length,12);glb.writeUInt32LE(0x4e4f534a,16);padded.copy(glb,20);await fs.writeFile(path.join(temp,'Notebook','empty.glb'),glb);
await fs.writeFile(path.join(temp, 'Notebook', 'triangle.obj'), 'o Triangle\nv -1 -1 0\nv 1 -1 0\nv 0 1 0\nf 1 2 3\n');
await fs.writeFile(path.join(temp, 'Notebook', 'triangle.stl'), 'solid triangle\nfacet normal 0 0 1\nouter loop\nvertex -1 -1 0\nvertex 1 -1 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid triangle\n');
await fs.writeFile(path.join(temp, 'Notebook', 'transform.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect id="target" x="40" y="30" width="90" height="50" fill="red"/></svg>');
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
  const expression = await fs.readFile(new URL('./raster-img1-browser.mjs', import.meta.url), 'utf8');
  console.log('RASTER_STAGE evaluate');
  const result = await Promise.race([call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId), new Promise((_, reject) => { const timer = setTimeout(() => reject(Error('Raster browser check timed out')), 90000); timer.unref(); })]);
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  const screenshot = await call('Page.captureScreenshot', {}, sessionId);
  await fs.writeFile('/tmp/nodevision-raster-img1.png', Buffer.from(screenshot.data, 'base64'));
  console.log('NV_RASTER_IMG1_BROWSER ' + JSON.stringify(result.result.value));
} finally {
  if (browser?.pid) { try { process.kill(-browser.pid, 'SIGKILL'); } catch {} }
  server?.closeAllConnections();
  if (server?.listening) await Promise.race([new Promise(resolve => server.close(resolve)), new Promise(resolve => setTimeout(resolve, 2000))]);
  await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}

import express from 'express';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createServerContext } from '../ApplicationSystem/shared/serverContext.mjs';
import createFileSaveRouter from '../ApplicationSystem/routes/api/fileSaveRoutes.js';

const root = path.resolve(import.meta.dirname, '..');
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-iot-editor-'));
const context = createServerContext({ runtimeRoot: temporary });
await fs.mkdir(context.notebookDir, { recursive: true });
await fs.mkdir(context.userSettingsDir, { recursive: true });
await fs.writeFile(path.join(context.notebookDir, 'LEDController.nodevision.iot.ino'), '// handwritten\nvoid setup() {}\nvoid loop() {}\n');
await fs.writeFile(path.join(context.notebookDir, 'Second.nodevision.iot.cpp'), '// second source\nint main() { return 0; }\n');
await fs.writeFile(path.join(context.notebookDir, 'Taken.nodevision.iot.ino'), '// existing file\n');
const app = express();
app.use(express.json({ limit: '50mb' }));
app.get('/', (_request, response) => response.type('html').send('<div class="panel-cell" id="cell"><div id="editor" style="height:650px"></div></div><pre id="result">RUNNING</pre><script type="module" src="/scripts/iot-editor-browser.mjs"></script>'));
app.get('/panels/createToolbar.mjs', (_request, response) => response.type('js').send('export function updateToolbarState(p){Object.assign(window.NodevisionState ||= {},p);} export function showToolbarSubToolbar(){} export function hideToolbarSubToolbar(){}'));
app.post('/test/external-change', async (_request, response) => {
  await fs.writeFile(path.join(context.notebookDir, 'LEDController.nodevision.iot.ino'), '// external edit\n');
  response.sendStatus(204);
});
app.use('/api', createFileSaveRouter(context));
app.use('/Notebook', express.static(context.notebookDir));
app.use('/scripts', express.static(path.join(root, 'scripts')));
app.use(express.static(path.join(root, 'ApplicationSystem/public')));
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
try {
  const code = await new Promise(resolve => {
    const child = spawn(process.execPath, [path.join(root, 'scripts/run-browser-regression.mjs'), `http://127.0.0.1:${server.address().port}/`, 'chromium', '45000'], { stdio: 'inherit' });
    child.on('exit', resolve);
  });
  process.exitCode = code ?? 1;
} finally { server.close(); server.closeAllConnections(); await fs.rm(temporary, { recursive: true, force: true }); }

// Nodevision/scripts/test-installed-simulated-worker.mjs
// Exercise staged or source simulation launchers and a fake descriptor worker in disposable Chromium.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildInstrumentationRelease } from '../ApplicationSystem/Instrumentation/deployment/ReleaseBuilder.mjs';

const sourceLauncher = process.env.NODEVISION_TEST_SOURCE_LAUNCHER === '1', desktopEntry = process.env.NODEVISION_TEST_DESKTOP_ENTRY === '1', temp = await mkdtemp('/tmp/nv-installed-worker-'), release = join(temp, 'release'), profiles = join(temp, 'profiles'), bin = join(temp, 'bin');
let child, socket;
try {
  await mkdir(profiles, { mode: 0o700 }); await mkdir(bin, { mode: 0o700 });
  await writeFile(join(bin, 'chromium'), '#!/bin/sh\nexec /usr/bin/chromium --headless --disable-gpu --disable-dev-shm-usage --remote-debugging-port=0 "$@"\n', { mode: 0o700 });
  if (!sourceLauncher) await buildInstrumentationRelease(release);
  if (sourceLauncher && desktopEntry) throw Error('Desktop entry verification requires a staged release.');
  const launcher = sourceLauncher ? fileURLToPath(new URL('./start-protected-instrumentation.mjs', import.meta.url)) : join(release, 'ApplicationSystem/Instrumentation/deployment/InstalledLauncher.mjs');
  const runtime = desktopEntry ? '/usr/bin/node' : process.execPath;
  if (desktopEntry) {
    const entry = await readFile(join(release, 'ApplicationSystem/Instrumentation/deployment/nodevision-instrumentation-simulation.desktop'), 'utf8');
    const exec = entry.split('\n').filter(line => line.startsWith('Exec='));
    if (exec.length !== 1 || exec[0] !== 'Exec=/usr/bin/node /opt/nodevision-instrumentation/releases/0.12.0/ApplicationSystem/Instrumentation/deployment/InstalledLauncher.mjs --simulate-usbtmc-worker' || !entry.includes('Name=Nodevision Instrumentation (Simulation)\n') || !entry.includes('physical devices remain disabled')) throw Error('Unexpected simulation desktop entry.');
  }
  for (const args of [['--simulate-usbtmc-worker', '--simulate-usbtmc-worker'], ['--recording-directory', '--simulate-usbtmc-worker']]) {
    const result = spawnSync(runtime, [launcher, ...args], { encoding: 'utf8' });
    if (result.status === 0 || !result.stderr.includes('Usage:')) throw Error('Installed launcher accepted invalid arguments.');
  }
  child = spawn(runtime, [launcher, '--profile-root', profiles, '--simulate-usbtmc-worker'], { env: { ...process.env, PATH: `${bin}:/usr/bin:/bin` }, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = ''; child.stderr.on('data', chunk => { stderr += chunk; }); child.stdout.resume();
  let debug;
  for (let i = 0; i < 300 && !debug; i++) {
    if (child.exitCode !== null) throw Error(`Installed launcher exited: ${stderr}`);
    const name = (await readdir(profiles)).find(item => item.startsWith('nodevision-instrumentation-'));
    if (name) try { debug = await readFile(join(profiles, name, 'DevToolsActivePort'), 'utf8'); } catch {}
    if (!debug) await new Promise(resolve => setTimeout(resolve, 50));
  }
  if (!debug) throw Error('Installed Chromium debugging endpoint unavailable.');
  const [port, debugPath] = debug.split('\n'); socket = new WebSocket(`ws://127.0.0.1:${port}${debugPath}`);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0; const pending = new Map();
  socket.onmessage = event => { const data = JSON.parse(event.data), item = pending.get(data.id); if (item) { pending.delete(data.id); data.error ? item.reject(Error(data.error.message)) : item.resolve(data.result); } };
  const call = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const target = (await call('Target.getTargets')).targetInfos.find(item => item.type === 'page');
  const session = (await call('Target.attachToTarget', { targetId: target.targetId, flatten: true })).sessionId;
  const evaluate = async expression => { const result = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, session); if (result.exceptionDetails) throw Error(result.exceptionDetails.text); return result.result.value; };
  async function wait(expression, label) { for (let i = 0; i < 300; i++) { if (await evaluate(expression).catch(() => false)) return; await new Promise(resolve => setTimeout(resolve, 50)); } throw Error(label); }
  async function click(id) {
    await evaluate(`document.getElementById(${JSON.stringify(id)}).scrollIntoView({block:'center'})`); await evaluate('new Promise(requestAnimationFrame)');
    const point = await evaluate(`(()=>{const r=document.getElementById(${JSON.stringify(id)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    await call('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point }, session); await call('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point }, session);
  }
  await wait("document.readyState==='complete'&&!!document.getElementById('scope-start')", 'Installed scope did not load.');
  if (!await evaluate("document.querySelector('meta[name=\"nodevision-fake-usbtmc-os-worker\"]')?.content==='enabled'")) throw Error('Installed launcher did not enable its simulation worker.');
  await evaluate("document.getElementById('scope-instrument').value='tek-fake';document.getElementById('scope-channel').value='ch1'");
  await click('scope-start'); await wait("document.getElementById('scope-review').open", 'Fake scope review did not open.');
  if (!await evaluate("document.getElementById('scope-review-details').textContent.includes('simulated OS worker')")) throw Error('Scope review did not identify the simulated worker.');
  await click('scope-approve'); await wait("document.getElementById('scope-status').textContent.includes('Acquisition completed')", 'Installed fake scope did not acquire.');
  if (!await evaluate("document.getElementById('scope-measurements').textContent.includes('Vpp')")) throw Error('Installed fake scope did not measure its samples.');
  socket.close(); socket = null;
  const stopped = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal }))); child.kill('SIGTERM');
  const exit = await stopped; child = null; if (exit.code !== 0) throw Error(`Installed launcher shutdown failed: ${JSON.stringify(exit)} ${stderr}`);
  if ((await readdir(profiles)).length) throw Error('Installed launcher did not clean its temporary profile.');
  console.log('NV_SIMULATION_LAUNCHER ' + JSON.stringify({ stagedRelease: !sourceLauncher, desktopEntry, acquisition: 'simulated socket and descriptor worker', physicalDevices: false, cleanup: 'confirmed' }));
} finally {
  socket?.close();
  if (child && child.exitCode === null) { const stopped = new Promise(resolve => child.once('exit', resolve)); child.kill('SIGTERM'); await stopped; }
  await rm(temp, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
}

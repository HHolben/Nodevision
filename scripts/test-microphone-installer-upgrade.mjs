// Exercise the documented Ubuntu installer against an older disposable install.
// This does not claim to reproduce an unknown Fedora update procedure.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmod, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = resolve(fileURLToPath(new URL('..', import.meta.url)));
const baseline = process.env.NV_INSTALL_BASELINE || '872c9397';
const temp = await mkdtemp('/tmp/nv-mic-upgrade-');
const install = join(temp, 'installation'), home = join(temp, 'home'), bin = join(temp, 'bin');
let server;
const run = (cmd, args, options = {}) => {
  const result = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, ...options });
  if (result.error || result.status !== 0) throw Error(`${cmd} failed (${result.status}): ${result.error || ''}\n${result.stdout || ''}\n${result.stderr || ''}`);
  return result.stdout;
};
const hash = async file => createHash('sha256').update(await readFile(file)).digest('hex');
const required = [
  'ApplicationSystem/Instrumentation/BrowserMicrophoneOrigin.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/BrowserMicrophoneSessions.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/BrowserMicrophoneRoutes.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/BrowserMicrophoneCompanion.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/MicrophoneAuthorization.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/MicrophoneChannelMode.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/app.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/index.html',
  'ApplicationSystem/Instrumentation/browser-microphone/TrustedMicrophoneShell.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/trusted-shell/shell.js',
  'ApplicationSystem/public/DeviceManagement/MicrophonePcmWorklet.js',
  'ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavEditorRecording.mjs',
  'ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavRecordingControls.mjs',
  'ApplicationSystem/core/trustedMicrophoneShellConfig.mjs',
  'ApplicationSystem/server.mjs',
];
try {
  await mkdir(install); await mkdir(home); await mkdir(bin);
  // The installer only checks that openscad is on PATH; this unrelated
  // application is unavailable in some test containers and is not run here.
  const openscad = join(bin, 'openscad'); await writeFile(openscad, '#!/bin/sh\nexit 0\n'); await chmod(openscad, 0o755);
  const archive = spawn('git', ['archive', baseline], { cwd: source, stdio: ['ignore', 'pipe', 'inherit'] });
  const extract = spawn('tar', ['-x', '-C', install], { stdio: ['pipe', 'inherit', 'inherit'] });
  archive.stdout.pipe(extract.stdin);
  const statuses = await Promise.all([archive, extract].map(p => new Promise((done, reject) => { p.once('error', reject); p.once('exit', code => done(code)); })));
  assert.deepEqual(statuses, [0, 0], 'historical installation could not be created');
  assert.throws(() => run('git', ['cat-file', '-e', `${baseline}:ApplicationSystem/Instrumentation/browser-microphone/BrowserMicrophoneSessions.mjs`], { cwd: source }), /failed/, 'baseline must precede microphone implementation');
  const userDirs = ['Notebook', 'UserData', 'UserSettings', 'ServerData', 'ServerSettings'];
  for (const dir of userDirs) { await mkdir(join(install, dir), { recursive: true }); await writeFile(join(install, dir, 'nv-upgrade-sentinel'), `preserve ${dir}\n`); }
  const env = { ...process.env, HOME: home, PATH: `${bin}:${process.env.PATH}`, ELECTRON_SKIP_BINARY_DOWNLOAD: '1' };
  // Optional offline mode uses an isolated copy of npm's existing cache.
  if (process.env.NV_INSTALL_OFFLINE === '1') {
    const cache = join(temp, 'npm-cache'); await mkdir(cache);
    if (process.env.HOME) await cp(join(process.env.HOME, '.npm', '_cacache'), join(cache, '_cacache'), { recursive: true });
    env.npm_config_cache = cache; env.npm_config_offline = 'true';
  }
  const output = run('bash', ['Installers/Linux/install-nodevision-ubuntu.sh', '--prefix', install, '--skip-deps', '--skip-speech'], { cwd: source, env, timeout: 300000 });
  assert.match(output, /Install complete\./);
  for (const dir of userDirs) assert.equal(await readFile(join(install, dir, 'nv-upgrade-sentinel'), 'utf8'), `preserve ${dir}\n`, `${dir} was changed`);
  for (const name of required) assert.equal(await hash(join(install, name)), await hash(join(source, name)), `${name} not updated`);
  run(process.execPath, ['--input-type=module', '-e', 'await import("esbuild")'], { cwd: install, env });
  const probe = createServer(); await new Promise(done => probe.listen(0, '127.0.0.1', done));
  const port = probe.address().port; await new Promise(done => probe.close(done));
  server = spawn('npm', ['start'], { cwd: install, env: { ...env, HOST: '127.0.0.1', PORT: String(port), NODEVISION_PHP_ENABLED: '0' }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  let logs = ''; for (const stream of [server.stdout, server.stderr]) stream.on('data', part => { logs += part; });
  let available = false;
  for (let i = 0; i < 300; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/`)).status < 500) { available = true; break; } } catch {} if (server.exitCode !== null) break; await new Promise(done => setTimeout(done, 100)); }
  assert.ok(available, `ordinary npm start failed: ${logs}`);
  let browserWorkflowTested = false;
  if (process.env.NV_INSTALL_BROWSER === '1') {
    const journey = run(process.execPath, [join(install, 'scripts/inst-021-p2b-user-journey.mjs')], {
      cwd: install, env: { ...env, NV_P2B_USE_INSTALL_SETTING: '1' }, timeout: 300000,
    });
    assert.match(journey, /NV_P2B_VISIBLE_JOURNEY/);
    process.stdout.write(journey);
    browserWorkflowTested = true;
  }
  console.log(JSON.stringify({ baseline, mechanism: 'Ubuntu source-tree installer', userDataPreserved: userDirs, requiredFilesMatched: required.length, esbuildAvailable: true, ordinaryStartupAvailable: true, browserWorkflowTested }));
} finally {
  if (server) {
    // npm may exit before its Node child; kill the complete disposable group.
    try { process.kill(-server.pid, 'SIGTERM'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
    await new Promise(done => setTimeout(done, 300));
    try { process.kill(-server.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
    await new Promise(done => { if (server.exitCode !== null || server.signalCode !== null) return done(); server.once('exit', done); setTimeout(done, 3000).unref(); });
  }
  if (process.env.NV_INSTALL_KEEP_TEMP === '1') console.error(`Disposable test retained at ${temp}`);
  else await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

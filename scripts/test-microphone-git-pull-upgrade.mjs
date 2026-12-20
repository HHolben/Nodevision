// Upgrade an isolated older Git installation using the same git pull as Fedora.
// Only committed objects from the source repository enter the installation.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const source = resolve(fileURLToPath(new URL('..', import.meta.url)));
const baseline = process.env.NV_GIT_BASELINE || '872c9397';
const target = process.env.NV_GIT_TARGET || 'main';
const temp = await mkdtemp('/tmp/nv-git-upgrade-');
const install = join(temp, 'installation');
const userDirs = ['Notebook', 'UserData', 'UserSettings', 'ServerData', 'ServerSettings'];
let server;
const run = (command, args, options = {}) => {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, ...options });
  if (result.error || result.status !== 0) throw Error(`${command} ${args.join(' ')} failed (${result.status}): ${result.error || result.stderr || result.stdout}`);
  return result.stdout.trim();
};
const required = [
  'start-servers.js', 'ApplicationSystem/server.mjs',
  'ApplicationSystem/Instrumentation/BrowserMicrophoneOrigin.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/BrowserMicrophoneRoutes.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/BrowserMicrophoneSessions.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/BrowserMicrophoneCompanion.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/MicrophoneAuthorization.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/MicrophoneAcquisitionUi.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/app.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/index.html',
  'ApplicationSystem/Instrumentation/browser-microphone/TrustedMicrophoneShell.mjs',
  'ApplicationSystem/Instrumentation/browser-microphone/trusted-shell/shell.js',
  'ApplicationSystem/public/DeviceManagement/BrowserMicrophoneHandoff.mjs',
  'ApplicationSystem/public/DeviceManagement/MicrophonePcmWorklet.js',
  'ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavEditorRecording.mjs',
  'ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/WavRecordingControls.mjs',
];
try {
  run('git', ['clone', '--shared', '--no-checkout', source, install]);
  run('git', ['checkout', '-b', 'test-upgrade', baseline], { cwd: install });
  assert.throws(() => run('git', ['cat-file', '-e', `${baseline}:ApplicationSystem/Instrumentation/browser-microphone/BrowserMicrophoneSessions.mjs`], { cwd: install }));
  for (const dir of userDirs) {
    await mkdir(join(install, dir), { recursive: true });
    await writeFile(join(install, dir, 'nv-git-upgrade-sentinel'), `preserve ${dir}\n`);
  }
  run('git', ['pull', '--ff-only', 'origin', target], { cwd: install });
  const revision = run('git', ['rev-parse', 'HEAD'], { cwd: install });
  assert.equal(revision, run('git', ['rev-parse', target], { cwd: source }));
  for (const dir of userDirs) assert.equal(await readFile(join(install, dir, 'nv-git-upgrade-sentinel'), 'utf8'), `preserve ${dir}\n`);
  for (const name of required) {
    run('git', ['ls-files', '--error-unmatch', name], { cwd: install });
    const expected = run('git', ['rev-parse', `${revision}:${name}`], { cwd: source });
    const actual = run('git', ['hash-object', name], { cwd: install });
    assert.equal(actual, expected, `${name} does not match committed revision`);
  }
  let startup = 'not attempted';
  let browser = 'not attempted';
  if (process.env.NV_GIT_BROWSER === '1' && process.env.NV_GIT_INSTALL_DEPS !== '1') throw Error('Browser regression requires NV_GIT_INSTALL_DEPS=1.');
  if (process.env.NV_GIT_INSTALL_DEPS === '1') {
    // This is a clean install from npm's normal cache/registry, never a copy
    // of the development node_modules. Use npm_config_offline=true if desired.
    run('npm', ['ci'], { cwd: install, env: { ...process.env, ELECTRON_SKIP_BINARY_DOWNLOAD: '1' }, timeout: 300000 });
    const probe = createServer(); await new Promise(done => probe.listen(0, '127.0.0.1', done));
    const port = probe.address().port; await new Promise(done => probe.close(done));
    const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), NODEVISION_PHP_ENABLED: '0' };
    delete env.NODEVISION_MICROPHONE_SHELL; delete env.NODEVISION_ROOT;
    server = spawn(process.execPath, ['start-servers.js'], { cwd: install, env, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
    let logs = ''; for (const stream of [server.stdout, server.stderr]) stream.on('data', chunk => { logs += chunk; });
    for (let i = 0; i < 300; i++) {
      try { const response = await fetch(`http://localhost:${port}/`, { redirect: 'manual' }); if (response.status < 500) { startup = `HTTP ${response.status}`; break; } } catch {}
      if (server.exitCode !== null) break;
      await new Promise(done => setTimeout(done, 100));
    }
    assert.notEqual(startup, 'not attempted', `ordinary startup failed: ${logs}`);
    if (process.env.NV_GIT_BROWSER === '1') {
      // Use only the pulled revision's own production browser harness and
      // application files. Adapt the fake recording duration for test hosts
      // where the fake audio device cannot deliver five seconds in real time.
      // This older harness programmatically prepares the workspace and accepts
      // its review; it does not reproduce a missing physical confirmation.
      const sourcePath = join(install, 'scripts/inst-021-p2b-brave-acceptance.mjs');
      let script = await readFile(sourcePath, 'utf8');
      const beforeProposal = `  await click(workspace, '[data-wav-action="start"]'); await wait(isolated, \`document.querySelector('#proposal').textContent.includes('p2b-production.wav') && !document.querySelector('#record').disabled\`, 'reviewed workspace proposal');`;
      const savedBytes = `  const savedBytes = await readFile(join(temp, 'Notebook', 'p2b-production.wav'));`;
      assert.ok(script.includes(beforeProposal) && script.includes(savedBytes) && script.includes('wav.frames !== 240000'), 'the committed browser harness is not compatible with this test');
      script = script.replace(beforeProposal, `  await evaluate(workspace, \`document.querySelector('[data-wav-field="duration"]').value='0.2'\`);\n${beforeProposal}`)
        .replace(savedBytes, `${savedBytes}\n  await evaluate(workspace, \`document.querySelector('[data-wav-field="duration"]').value='5'\`);`)
        .replace('wav.frames !== 240000', 'wav.frames !== 9600');
      if (process.env.NV_GIT_TEST_NO_SANDBOX === '1') script = script.replace("['--headless', '--disable-gpu'", "['--headless', '--no-sandbox', '--disable-gpu'");
      const harness = join(install, 'scripts/inst-021-p2b-git-upgrade-harness.mjs');
      await writeFile(harness, script);
      const browserEnv = { ...env }; delete browserEnv.NODEVISION_FREEZE_WORKSPACE;
      const output = run(process.execPath, [harness], { cwd: install, env: browserEnv, timeout: 300000 });
      assert.match(output, /NV_P2B_BRAVE_NORMAL_START/);
      browser = 'synthetic separate-window workflow passed with programmatic workspace setup';
    }
  }
  console.log(JSON.stringify({ baseline, revision, mechanism: 'git pull --ff-only origin main', committedComponents: required.length, preserved: userDirs, startup, browser }));
} finally {
  if (server) {
    try { process.kill(-server.pid, 'SIGTERM'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
    await new Promise(done => setTimeout(done, 1000));
    try { process.kill(-server.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
  }
  if (process.env.NV_GIT_KEEP_TEMP === '1') console.error(`Disposable checkout retained at ${temp}`);
  else await rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

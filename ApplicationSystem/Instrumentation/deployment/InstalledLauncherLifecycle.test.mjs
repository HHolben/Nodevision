// Nodevision/ApplicationSystem/Instrumentation/deployment/InstalledLauncherLifecycle.test.mjs
// Exercise the staged simulation launcher with a disposable browser stand-in, not a physical device or graphical browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildInstrumentationRelease } from './ReleaseBuilder.mjs';

const fakeBrowser = `#!/usr/bin/node
const http = require('node:http'), fs = require('node:fs');
const target = process.argv.find(value => value.startsWith('--app='));
if (!target) process.exit(2);
http.get(target.slice(6), launch => {
  if (launch.statusCode !== 303 || !launch.headers.location) process.exit(3);
  http.get(new URL(launch.headers.location, target.slice(6)), response => {
    let bytes = 0; response.on('data', chunk => { bytes += chunk.length; });
    response.on('end', () => fs.writeFileSync(process.env.NV_FAKE_BROWSER_RESULT, JSON.stringify({ status: response.statusCode, policy: response.headers['permissions-policy'], bytes })));
  }).on('error', () => process.exit(4));
}).on('error', () => process.exit(5));
setInterval(() => {}, 1000);
`;

test('staged launcher denies physical microphone access and cleans its owned profile on shutdown', async () => {
  const temporary = await mkdtemp('/tmp/nv-launcher-lifecycle-'), release = join(temporary, 'release'), bin = join(temporary, 'bin'), profiles = join(temporary, 'profiles');
  let child;
  try {
    await mkdir(bin, { mode: 0o700 }); await mkdir(profiles, { mode: 0o700 });
    await writeFile(join(bin, 'chromium'), fakeBrowser, { mode: 0o700 }); await buildInstrumentationRelease(release);
    const resultPath = join(temporary, 'result.json');
    child = spawn(process.execPath, [join(release, 'ApplicationSystem/Instrumentation/deployment/InstalledLauncher.mjs'), '--profile-root', profiles],
      { env: { ...process.env, PATH: `${bin}:/usr/bin:/bin`, NV_FAKE_BROWSER_RESULT: resultPath }, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = ''; child.stderr.on('data', data => { stderr += data; });
    let result;
    for (let i = 0; i < 200 && !result; i++) {
      if (child.exitCode !== null) throw Error(`Launcher exited prematurely: ${stderr}`);
      try { result = JSON.parse(await readFile(resultPath, 'utf8')); } catch { await new Promise(resolve => setTimeout(resolve, 25)); }
    }
    assert.ok(result, 'fake browser reached the protected server'); assert.equal(result.status, 200);
    assert.match(result.policy, /microphone=\(\)/); assert.ok(result.bytes > 1000);
    const exited = new Promise(resolve => child.once('exit', (code, signal) => resolve({ code, signal })));
    let timer; child.kill('SIGTERM');
    const outcome = await Promise.race([exited, new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Launcher shutdown timed out')), 12000); })]).finally(() => clearTimeout(timer));
    assert.equal(outcome.code, 0); assert.deepEqual(await readdir(profiles), []); child = null;
  } finally { if (child && child.exitCode === null && child.signalCode === null) { const exited = new Promise(resolve => child.once('exit', resolve)); child.kill('SIGKILL'); await exited; } await rm(temporary, { recursive: true, force: true }); }
});

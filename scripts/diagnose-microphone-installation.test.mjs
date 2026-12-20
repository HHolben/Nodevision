import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec = promisify(execFile);
const script = new URL('./diagnose-microphone-installation.mjs', import.meta.url).pathname;

test('standalone JSON diagnosis identifies missing files and guarded route without exposing settings', async () => {
  const root = await mkdtemp(join(tmpdir(), 'nv-mic-diagnostic-'));
  const server = http.createServer((req, res) => {
    if (req.url.endsWith('/diagnostic/status')) { res.writeHead(403, { 'Content-Type': 'application/json' }); return res.end('{"error":"Local authenticated workspace required."}'); }
    res.writeHead(200); res.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    await mkdir(join(root, 'ServerSettings'));
    await mkdir(join(root, 'ApplicationSystem'));
    await mkdir(join(root, 'ApplicationSystem/Instrumentation/browser-microphone'), { recursive: true });
    await mkdir(join(root, 'ApplicationSystem/public/fixture'), { recursive: true });
    await writeFile(join(root, 'ApplicationSystem/Instrumentation/browser-microphone/app.mjs'), "import './first.mjs';\nimport '/fixture/public.mjs';\nimport '/dynamic/server-route.mjs';\n");
    await writeFile(join(root, 'ApplicationSystem/Instrumentation/browser-microphone/first.mjs'), "export { example } from './missing-transitive.mjs';\n");
    await writeFile(join(root, 'ApplicationSystem/public/fixture/public.mjs'), 'export const example = 1;');
    await writeFile(join(root, 'package.json'), '{"version":"test-version","scripts":{"start":"node start-servers.js"},"devDependencies":{"esbuild":"^0.19.2"}}');
    await writeFile(join(root, 'ApplicationSystem/server.mjs'), "const shell = process.env.NODEVISION_MICROPHONE_SHELL === '1';");
    await writeFile(join(root, 'ServerSettings/Instrumentation.json'), '{"trustedMicrophoneShell":true,"secret":"do-not-print"}');
    const before = await readdir(root);
    const { stdout } = await exec(process.execPath, [script, '--root', root, '--port', String(server.address().port), '--json'], { env: { ...process.env, NODEVISION_MICROPHONE_SHELL: '0' } });
    const report = JSON.parse(stdout);
    assert.equal(report.nodevisionVersion, 'test-version');
    assert.equal(report.startup.shellEnvironment, '0');
    assert.equal(report.startup.installationShellSetting, true);
    assert.equal(report.startup.configurationSupportPresent, false);
    assert.equal(report.startup.legacyEnvironmentSupportPresent, true);
    assert.equal(report.startup.expectedMode, 'separate-window');
    assert.equal(report.routes.guardedSessionStatusRouteResponded, true);
    assert.equal(report.files['ApplicationSystem/Instrumentation/BrowserMicrophoneOrigin.mjs'].present, false);
    assert.equal(report.files['ApplicationSystem/Instrumentation/browser-microphone/first.mjs'].present, true);
    assert.equal(report.files['ApplicationSystem/Instrumentation/browser-microphone/missing-transitive.mjs'].present, false);
    assert.equal(report.files['ApplicationSystem/Instrumentation/browser-microphone/missing-transitive.mjs'].importedBy, 'ApplicationSystem/Instrumentation/browser-microphone/first.mjs');
    assert.equal(report.files['ApplicationSystem/public/fixture/public.mjs'].present, true);
    assert.ok(report.staticImportInventory.unresolvedBrowserImports.includes('ApplicationSystem/public/dynamic/server-route.mjs'));
    assert.equal(report.files['ApplicationSystem/Instrumentation/browser-microphone/MicrophoneChannelMode.mjs'].required, false);
    assert.ok(report.findings.some(item => item.includes('development dependency')));
    assert.ok(report.findings.some(item => item.startsWith('Missing ')));
    assert.equal(stdout.includes('do-not-print'), false);
    assert.deepEqual(await readdir(root), before);
    const enabled = await exec(process.execPath, [script, '--root', root, '--port', String(server.address().port), '--json'], { env: { ...process.env, NODEVISION_MICROPHONE_SHELL: '1' } });
    assert.equal(JSON.parse(enabled.stdout).startup.expectedMode, 'single-tab');
  } finally { await new Promise(resolve => server.close(resolve)); await rm(root, { recursive: true, force: true }); }
});

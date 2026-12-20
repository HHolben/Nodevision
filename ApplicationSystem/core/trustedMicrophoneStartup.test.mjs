import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

test('normal startup honors installation opt-in and one-launch rollback', { timeout: 90000 }, async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-mic-startup-'));
  try {
    await fs.symlink(path.join(repo, 'ApplicationSystem'), path.join(root, 'ApplicationSystem'), 'dir');
    await fs.mkdir(path.join(root, 'ServerSettings'));
    const setting = path.join(root, 'ServerSettings', 'Instrumentation.json');
    const check = async ({ stored, override, enabled }) => {
      await fs.writeFile(setting, JSON.stringify({ trustedMicrophoneShell: stored }));
      const port = await freePort();
      const env = { ...process.env, NODEVISION_ROOT: root, HOST: '127.0.0.1', PORT: String(port), NODEVISION_PHP_ENABLED: '0' };
      delete env.NODEVISION_MICROPHONE_SHELL;
      if (override !== undefined) env.NODEVISION_MICROPHONE_SHELL = override;
      // start-servers.js is the entry point of `npm start`.
      const child = spawn(process.execPath, ['start-servers.js'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] });
      let log = '';
      child.stdout.on('data', chunk => { log += chunk; });
      child.stderr.on('data', chunk => { log += chunk; });
      try {
        let response;
        for (let attempt = 0; attempt < 200; attempt++) {
          try {
            response = await fetch(`http://127.0.0.1:${port}/`, { redirect: 'manual', headers: { 'sec-fetch-dest': 'document' } });
            break;
          } catch {
            if (child.exitCode !== null) throw new Error(`Server exited: ${log}`);
            await new Promise(resolve => setTimeout(resolve, 100));
          }
        }
        assert.ok(response, `Server failed to start: ${log}`);
        assert.equal(response.status === 303, enabled, `Unexpected workspace routing: ${log}`);
        if (enabled) assert.match(response.headers.get('location'), /^http:\/\/127\.0\.0\.1:\d+\/launch\/[a-f0-9]{64}$/);
      } finally {
        if (child.exitCode === null) {
          child.kill('SIGTERM');
          await new Promise(resolve => {
            const force = setTimeout(() => child.kill('SIGKILL'), 2000);
            child.once('exit', () => { clearTimeout(force); resolve(); });
          });
        }
      }
    };
    await check({ stored: true, enabled: true });
    await check({ stored: true, override: '0', enabled: false });
    await check({ stored: false, enabled: false });
    await check({ stored: false, override: '1', enabled: true });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

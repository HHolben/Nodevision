// Nodevision/ApplicationSystem/PreviewRuntime/bubblewrapPreview.test.mjs
// These tests exercise the real Linux namespace boundary using disposable preview jobs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import net from 'node:net';
import { LocalDevRunner } from './localDevRunner.mjs';
import { DEFAULT_PREVIEW_CONFIG } from './previewConfig.mjs';

const config = { ...DEFAULT_PREVIEW_CONFIG, runner: 'bubblewrap' };
const runner = new LocalDevRunner({ config });

test('bubblewrap preview isolates host files, environment, process visibility and networking', async () => {
  const root = await mkdtemp(join(tmpdir(), 'nodevision-preview-isolation-'));
  const work = await mkdtemp(join(tmpdir(), 'nodevision-preview-work-'));
  const previous = process.env.NODEVISION_ISOLATION_CANARY;
  const server = net.createServer(socket => socket.end('host-only'));
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const canary = join(root, 'outside-canary'); await writeFile(canary, 'private-canary');
    process.env.NODEVISION_ISOLATION_CANARY = 'environment-canary';
    const source = join(work, 'probe.py');
    await writeFile(source, `import os, pathlib, socket, json\ns=socket.socket(); s.settimeout(.2)\ntry: s.connect(('127.0.0.1', ${server.address().port})); network='connected'\nexcept OSError: network='blocked'\nprint(json.dumps({'canary': pathlib.Path(${JSON.stringify(canary)}).exists(), 'env': os.getenv('NODEVISION_ISOLATION_CANARY'), 'parent': os.getppid(), 'network': network, 'proc': os.listdir('/proc')}))\n`);
    const result = await runner.run({ language: 'python', sourcePath: source }, { signal: null });
    assert.equal(result.ok, true, result.stderr);
    const observed = JSON.parse(result.stdout);
    assert.equal(observed.canary, false); assert.equal(observed.env, null);
    assert.equal(observed.network, 'blocked'); assert.equal(observed.parent, 1);
    assert.equal(observed.proc.filter(item => /^\d+$/.test(item)).length <= 3, true);
  } finally {
    await new Promise(resolve => server.close(resolve));
    if (previous === undefined) delete process.env.NODEVISION_ISOLATION_CANARY; else process.env.NODEVISION_ISOLATION_CANARY = previous;
    await rm(root, { recursive: true, force: true }); await rm(work, { recursive: true, force: true });
  }
});

test('bubblewrap supports staged C++ and refuses an unapproved host tool path', async () => {
  const work = await mkdtemp(join(tmpdir(), 'nodevision-preview-tools-'));
  try {
    const cpp = join(work, 'sample.cpp');
    await writeFile(cpp, '#include <iostream>\nint main(){std::cout << "sandboxed-cpp";}\n');
    const result = await runner.run({ language: 'cpp', sourcePath: cpp }, { signal: null });
    assert.equal(result.ok, true, result.stderr); assert.equal(result.stdout, 'sandboxed-cpp');
    assert.equal((await readFile(cpp, 'utf8')).includes('sandboxed-cpp'), true);
    const unapproved = new LocalDevRunner({ config: { ...config, toolPaths: { ...config.toolPaths, python3: join(work, 'tool') } } });
    await assert.rejects(unapproved.run({ language: 'python', sourcePath: join(work, 'sample.py') }, { signal: null }), /system commands/);
  } finally { await rm(work, { recursive: true, force: true }); }
});

test('bubblewrap supports staged Java compilation and execution when a JDK is installed', async t => {
  try { await access('/usr/bin/javac'); } catch { t.skip('javac is not installed'); return; }
  const work = await mkdtemp(join(tmpdir(), 'nodevision-preview-java-'));
  try {
    const source = join(work, 'Demo.java');
    await writeFile(source, 'class Demo { public static void main(String[] args) { System.out.print("sandboxed-java"); } }\n');
    const result = await runner.run({ language: 'java', sourcePath: source }, { signal: null });
    assert.equal(result.ok, true, result.stderr); assert.equal(result.stdout, 'sandboxed-java');
  } finally { await rm(work, { recursive: true, force: true }); }
});

test('timed-out sandbox job cannot leave a detached descendant running', async () => {
  const work = await mkdtemp(join(tmpdir(), 'nodevision-preview-descendant-'));
  try {
    const source = join(work, 'fork.py');
    await writeFile(source, "import os,time,pathlib\nif os.fork()==0:\n os.setsid(); time.sleep(.7); pathlib.Path('/work/escaped').write_text('escaped'); os._exit(0)\ntime.sleep(10)\n");
    const result = await runner.run({ language: 'python', sourcePath: source, timeoutMs: 200 }, { signal: null });
    assert.equal(result.timedOut, true);
    await new Promise(resolve => setTimeout(resolve, 1000));
    await assert.rejects(access(join(work, 'escaped')), { code: 'ENOENT' });
  } finally { await rm(work, { recursive: true, force: true }); }
});

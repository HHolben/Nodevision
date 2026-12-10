// Private diagnostics retain state and errors, never audio samples.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createNativeRecordingDiagnostics } from './NativeRecordingDiagnostics.mjs';

test('private bounded log retains state and excludes preview sample data', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'nodevision-diagnostic-test-'));
  try {
    const log = createNativeRecordingDiagnostics(dir);
    log.command({ id: 1, command: 'prepare', options: { sampleRate: 48000, channels: 2, duration: 5 } });
    log.response({ event: 'preview', text: 'PRIVATE_SAMPLE', lines: [[1, 2, 3, 4]] });
    log.response({ event: 'verification', endpoint: { index: 0, name: 'Fixture input', max_input_channels: 2 }, indices: [1, 0], total: 2 });
    log.response({ event: 'state', state: 'recording', frames: 100, reason: '', cleanupStatus: 'pending' });
    log.response({ id: 1, error: 'example failure' }); log.close();
    const text = await readFile(log.path, 'utf8');
    assert.doesNotMatch(text, /PRIVATE_SAMPLE|lines/); assert.match(text, /example failure/); assert.match(text, /recording/); assert.match(text, /verification/); assert.match(text, /Fixture input/);
    assert.equal((await stat(log.path)).mode & 0o777, 0o600);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('last synchronized diagnostic survives unexpected process termination', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'nodevision-diagnostic-crash-'));
  try {
    const moduleUrl = new URL('./NativeRecordingDiagnostics.mjs', import.meta.url).href;
    const program = `import {createNativeRecordingDiagnostics} from ${JSON.stringify(moduleUrl)}; const d=createNativeRecordingDiagnostics(process.argv[1]); d.response({event:'state',state:'recording',frames:123,reason:'',cleanupStatus:'pending'}); console.log(d.path); setInterval(()=>{},1000);`;
    const child = spawn(process.execPath, ['--input-type=module', '-e', program, dir], { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = ''; const path = await new Promise((resolve, reject) => {
      child.once('error', reject); child.stdout.on('data', chunk => { output += chunk; if (output.includes('\n')) resolve(output.trim()); });
    });
    const exited = new Promise(resolve => child.once('close', resolve)); child.kill('SIGKILL'); await exited;
    const content = await readFile(path, 'utf8'); assert.match(content, /"frames":123/); assert.doesNotMatch(content, /session-exit/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

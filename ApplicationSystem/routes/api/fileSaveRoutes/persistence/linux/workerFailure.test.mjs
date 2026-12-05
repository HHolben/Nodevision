// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/workerFailure.test.mjs
// Disposable subprocess failures exercise the production client, not the real persistence worker.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { startWorker } from './workerClient.mjs';

async function fixture(source) {
  const dir = await mkdtemp('/tmp/nv-r1-worker-failure-'), launcherPath = join(dir, 'launcher.py');
  await writeFile(launcherPath, source);
  return { dir, worker: startWorker(dir, dir, { launcherPath }), async dispose() { this.worker.close(); await rm(dir, { recursive: true, force: true }); } };
}

test('child startup failure identifies the worker phase and preserves stderr', async () => {
  const f = await fixture("import sys\nprint('disposable worker startup failure', file=sys.stderr, flush=True)\nsys.exit(9)\n");
  try { await assert.rejects(f.worker.request({ op: 'ready' }), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE', operation: 'worker_startup', reason: 'exit_9', message: /disposable worker startup failure/ }); }
  finally { await f.dispose(); }
});

test('child termination after a successful response rejects the outstanding operation', async () => {
  const f = await fixture("import json,sys\nfor line in sys.stdin:\n req=json.loads(line)\n if req['op']=='ready': print(json.dumps({'id':req['id'],'result':'ready'}),flush=True)\n else:\n  print('disposable worker terminated',file=sys.stderr,flush=True)\n  sys.exit(7)\n");
  try {
    assert.equal(await f.worker.request({ op: 'ready' }), 'ready');
    await assert.rejects(f.worker.request({ op: 'save' }), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE', operation: 'worker_termination', reason: 'exit_7', message: /disposable worker terminated/ });
    await assert.rejects(f.worker.request({ op: 'ready' }), { code: 'PERSISTENCE_ISOLATION_UNAVAILABLE' });
  } finally { await f.dispose(); }
});

test('a malformed worker response fails every pending request', async () => {
  const f = await fixture("import sys\nsys.stdin.readline()\nprint('not-json',flush=True)\n");
  try {
    const results = await Promise.allSettled([f.worker.request({ op: 'ready' }), f.worker.request({ op: 'open' })]);
    assert.equal(results.every(result => result.status === 'rejected' && result.reason.code === 'PERSISTENCE_ISOLATION_UNAVAILABLE'), true);
  } finally { await f.dispose(); }
});

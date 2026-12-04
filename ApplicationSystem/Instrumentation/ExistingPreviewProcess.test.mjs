// Nodevision/ApplicationSystem/Instrumentation/ExistingPreviewProcess.test.mjs
// This disposable test shows why a completed unconfined job can remain a launch-time risk.

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LocalDevRunner } from '../PreviewRuntime/localDevRunner.mjs';
import { DEFAULT_PREVIEW_CONFIG } from '../PreviewRuntime/previewConfig.mjs';
import { launchProtectedBrowser } from './ProtectedBrowserLauncher.mjs';

test('an already detached local-dev descendant can read a later disposable profile canary', async () => {
  const root = await mkdtemp(join(tmpdir(), 'nodevision-old-preview-'));
  let launch;
  try {
    const control = join(root, 'control'), output = join(root, 'output'), source = join(root, 'job.py');
    const childCode = "import pathlib,sys,time\nc=pathlib.Path(sys.argv[1]); o=pathlib.Path(sys.argv[2])\nfor i in range(100):\n if c.exists():\n  o.write_text(pathlib.Path(c.read_text()).read_text()); break\n time.sleep(.05)\n";
    await writeFile(source, `import subprocess,sys\np=subprocess.Popen([sys.executable,'-c',${JSON.stringify(childCode)},${JSON.stringify(control)},${JSON.stringify(output)}],start_new_session=True,stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)\nprint(p.pid,flush=True)\n`);
    const runner = new LocalDevRunner({ config: { ...DEFAULT_PREVIEW_CONFIG, runner: 'local-dev' } });
    const result = await runner.run({ language: 'python', sourcePath: source }, { signal: null });
    assert.equal(result.ok, true, result.stderr); const descendant = Number(result.stdout.trim()); assert.ok(Number.isSafeInteger(descendant) && descendant > 1);
    launch = await launchProtectedBrowser({ browserArguments: ['--headless', '--disable-gpu'] });
    const canary = join(launch.profile, 'test-canary'); await writeFile(canary, 'disposable-existing-process-canary');
    await writeFile(control, canary);
    let contents;
    for (let i = 0; i < 100 && !contents; i++) { try { contents = await readFile(output, 'utf8'); } catch { await new Promise(resolve => setTimeout(resolve, 50)); } }
    assert.equal(contents, 'disposable-existing-process-canary');
  } finally {
    if (launch) await launch.close(); await rm(root, { recursive: true, force: true });
  }
});

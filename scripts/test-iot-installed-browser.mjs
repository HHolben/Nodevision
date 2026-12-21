// Test a disposable installation-like application tree with the existing dependencies linked read-only by convention.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'nv-iot-installed-'));
try {
  const application = path.join(temporary, 'ApplicationSystem');
  await fs.cp(path.join(root, 'ApplicationSystem'), application, { recursive:true,
    filter:source => !source.includes(`${path.sep}build${path.sep}`) && !source.endsWith(`${path.sep}build`) && !source.includes(`${path.sep}node_modules${path.sep}`) && !source.endsWith(`${path.sep}node_modules`) });
  await fs.symlink(path.join(root, 'node_modules'), path.join(temporary, 'node_modules'), 'dir');
  const code = await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, 'scripts/test-iot-production-browser.mjs')], {
      stdio:'inherit', env:{ ...process.env, NODEVISION_IOT_APPLICATION_ROOT:application },
    });
    child.once('error', reject); child.once('exit', resolve);
  });
  process.exitCode = code ?? 1;
} finally { await fs.rm(temporary, { recursive:true, force:true, maxRetries:5, retryDelay:100 }); }

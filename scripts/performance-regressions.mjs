// Nodevision/scripts/performance-regressions.mjs
// Run existing deterministic performance probes in independent, time-limited processes and retain their raw output.
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { validatePerformanceResult } from './performance-result-validation.mjs';
import { adapters } from './performance-adapters.mjs';

const chosen = process.argv.find(arg => arg.startsWith('--only='))?.slice(7).split(',') ?? Object.keys(adapters);
const output = process.argv.find(arg => arg.startsWith('--output='))?.slice(9);
const repeat = Number(process.argv.find(arg => arg.startsWith('--repeat='))?.slice(9) ?? 1);
if (!Number.isInteger(repeat) || repeat < 1 || repeat > 10) throw Error('Repeat must be an integer from 1 to 10.');
if (chosen.some(name => !adapters[name])) throw Error(`Unknown adapter. Choose: ${Object.keys(adapters).join(', ')}`);
async function run(name) {
  const adapter = adapters[name], started = performance.now();
  return new Promise(resolve => {
    const child = spawn(process.execPath, [adapter.script], {stdio: ['ignore', 'pipe', 'pipe']});
    let stdout = '', stderr = '', timedOut = false, overflow = false, killTimer = null;
    const stop = () => {
      child.kill();
      if (!killTimer) killTimer = setTimeout(() => child.kill('SIGKILL'), 5000);
    };
    const capture = (stream, value) => {
      if (stream === 'stdout') stdout += value; else stderr += value;
      if (stdout.length + stderr.length > 4 * 1024 * 1024) { overflow = true; stop(); }
    };
    child.stdout.setEncoding('utf8').on('data', value => capture('stdout', value));
    child.stderr.setEncoding('utf8').on('data', value => capture('stderr', value));
    const timer = setTimeout(() => { timedOut = true; stop(); }, 60000);
    child.on('error', error => { stderr += error.message; });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      clearTimeout(killTimer);
      const result = {name, endpoint: adapter.endpoint, command: `node ${adapter.script}`, durationMs: performance.now() - started, code, signal, timedOut, overflow, stdout, stderr};
      result.validationError = validatePerformanceResult(result);
      resolve(result);
    });
  });
}
const results = [];
for (let iteration = 0; iteration < repeat; iteration++) {
  const order = iteration % 2 ? [...chosen].reverse() : chosen;
  for (const name of order) results.push({...await run(name), iteration: iteration + 1});
}
const report = {createdAt: new Date().toISOString(), node: process.version, platform: process.platform, architecture: process.arch, results};
const json = JSON.stringify(report, null, 2) + '\n';
if (output) await writeFile(output, json); else process.stdout.write(json);
for (const result of results) console.error(`${result.name}: ${!result.validationError ? 'complete' : `FAILED: ${result.validationError}`} (${result.durationMs.toFixed(0)} ms); ${result.endpoint}`);
if (results.some(result => result.validationError)) process.exitCode = 1;

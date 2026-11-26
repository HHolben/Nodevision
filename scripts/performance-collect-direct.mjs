// Nodevision/scripts/performance-collect-direct.mjs
// Collect and validate raw outputs from shell-launched performance probes without creating child processes.
import { readFile, writeFile } from 'node:fs/promises';
import { adapters } from './performance-adapters.mjs';
import { validatePerformanceResult } from './performance-result-validation.mjs';

const [directory, output, repetitionsText] = process.argv.slice(2);
const repetitions = Number(repetitionsText);
if (!directory || !output || !Number.isInteger(repetitions) || repetitions < 1 || repetitions > 10) throw Error('Invalid direct benchmark collection arguments.');
const results = [];
for (let iteration = 1; iteration <= repetitions; iteration++) {
  const names = Object.keys(adapters);
  if (iteration % 2 === 0) names.reverse();
  for (const name of names) {
    const prefix = `${directory}/${iteration}-${name}`;
    const [stdout, stderr, status] = await Promise.all(['stdout', 'stderr', 'status'].map(suffix => readFile(`${prefix}.${suffix}`, 'utf8')));
    const code = Number(status.trim());
    if (!Number.isInteger(code)) throw Error(`Invalid process status for ${name}.`);
    const result = {name, iteration, endpoint: adapters[name].endpoint, command: `node ${adapters[name].script}`, code, signal: null, timedOut: code === 124, overflow: false, stdout, stderr};
    result.validationError = validatePerformanceResult(result);
    results.push(result);
  }
}
const report = {createdAt: new Date().toISOString(), node: process.version, platform: process.platform, architecture: process.arch, method: 'Independent shell-launched processes; counterbalanced adapter order.', results};
await writeFile(output, JSON.stringify(report, null, 2) + '\n');
for (const result of results) console.error(`${result.name} #${result.iteration}: ${result.validationError ?? 'complete'}; ${result.endpoint}`);
if (results.some(result => result.validationError)) process.exitCode = 1;

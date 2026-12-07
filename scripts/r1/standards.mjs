// Nodevision/scripts/r1/standards.mjs
// Preserve the dirty-source audit's failures and distinguish manual-review requirements.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFileSync } from 'node:fs';
import { reviewIsCurrent } from './standardsReviews.mjs';
const exec = promisify(execFile);
let report;
try { const result = await exec(process.execPath, ['scripts/audit-dirty-standards.mjs', '--json'], { maxBuffer: 8 * 1024 * 1024 }); report = JSON.parse(result.stdout); }
catch (error) {
  try { report = JSON.parse(error.stdout); }
  catch { console.error(`FAIL standards audit could not run: ${error.message}`); process.exit(1); }
}
console.log(`Standards: ${report.checked} JavaScript files checked, ${report.failed} failed.`);
for (const item of report.files.filter(file => file.violations.length)) console.log(`FAIL ${item.path}: ${item.violations.join('; ')}`);
let reviews;
try { reviews = JSON.parse(readFileSync(new URL('./standards-reviews.json', import.meta.url), 'utf8')); }
catch (error) { console.error(`FAIL standards review record unavailable or invalid: ${error.message}`); process.exit(1); }
let pending = 0;
for (const file of new Set([...report.manualReview, ...Object.keys(reviews)])) {
  let reviewed = false;
  try { reviewed = reviewIsCurrent(readFileSync(file), reviews[file]); } catch {}
  if (reviewed) console.log(`PASS manual standards review: ${file}`);
  else { pending++; console.log(`BLOCKED manual standards review: ${file}`); }
}
if (report.failed) process.exitCode = 1;
else if (pending) process.exitCode = 2;

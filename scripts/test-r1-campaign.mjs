// Nodevision/scripts/test-r1-campaign.mjs
// Run implemented R1 gates and explicitly report unimplemented or blocked coverage.
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { classifyCampaignGroup, campaignExitCode } from './r1/campaignClassification.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const deviceDir = 'ApplicationSystem/public/DeviceManagement';
const deviceTests = readdirSync(path.join(root, deviceDir)).filter(name => name.endsWith('.test.mjs')).sort().map(name => `${deviceDir}/${name}`);
const node = process.execPath;
const captureId = randomBytes(8).toString('hex');
const checks = [
  { level: 0, name: 'environment and worker startup', command: node, args: ['scripts/r1/environment.mjs'], blockedExit: 2 },
  { level: 1, name: 'existing R1 components and mutation checks', command: node, args: ['scripts/test-r1-persistence.mjs', 'component'] },
  { level: 1, name: 'campaign outcome classification and review validity', command: node, args: ['--test', 'scripts/r1/campaignClassification.test.mjs', 'scripts/r1/standardsReviews.test.mjs'] },
  { level: 1, name: 'device contracts and permissions', command: node, args: ['--test', ...deviceTests] },
  { level: 1, name: 'dirty source standards audit', command: node, args: ['scripts/r1/standards.mjs'], blockedExit: 2 },
  { level: 1, name: 'whitespace and conflict markers', command: 'git', args: ['diff', '--check'] },
  { level: 2, name: 'real persistence and isolation', command: node, args: ['scripts/test-r1-persistence.mjs', 'worker'] },
  { level: 2, name: 'worker startup and termination faults', command: node, args: ['--test', 'ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/workerFailure.test.mjs'] },
  { level: 2, name: 'recent-files concurrent manifest writes', command: node, args: ['--test', 'ApplicationSystem/public/RecentFiles.test.mjs', 'ApplicationSystem/public/RecentFilesManifestClient.test.mjs', 'ApplicationSystem/routes/api/recentFiles.test.mjs', 'ApplicationSystem/routes/api/recentFilesConcurrent.test.mjs'] },
  { level: 2, name: 'preview runtime and protected origin', command: node, args: ['--test', 'ApplicationSystem/Instrumentation/ExistingPreviewProcess.test.mjs', 'ApplicationSystem/Instrumentation/PreviewRuntimeBoundary.test.mjs', 'ApplicationSystem/Instrumentation/ProtectedInstrumentationServer.test.mjs'] },
  { level: 3, name: 'authenticated application editor workflows', command: node, args: ['scripts/test-r1-persistence.mjs', 'browser'], timeoutMs: 3000000 },
  { level: 3, name: 'protected Chromium and fake devices', command: node, args: ['scripts/test-protected-instrumentation.mjs'] },
  { level: 4, name: 'visual comparison safety tests', command: 'python3', args: ['scripts/r1/compare_screenshots_test.py'], blockedExit: 2 },
  { level: 4, name: 'large raster browser geometry at DPR 1', command: node, args: ['scripts/test-raster-large-browser.mjs'], env: { NV_RASTER_DEVICE_SCALE_FACTOR: '1', NV_RASTER_SCREENSHOT: path.join(os.tmpdir(), `nodevision-r1-${captureId}-raster-dpr1.png`) } },
  { level: 4, name: 'large raster browser geometry at DPR 2', command: node, args: ['scripts/test-raster-large-browser.mjs'], env: { NV_RASTER_DEVICE_SCALE_FACTOR: '2', NV_RASTER_SCREENSHOT: path.join(os.tmpdir(), `nodevision-r1-${captureId}-raster-dpr2.png`) } }
];
const wanted = process.argv[2] || 'all';
if (!['all', '0', '1', '2', '3', '4'].includes(wanted) || process.argv.length > 3) { console.error('Usage: node scripts/test-r1-campaign.mjs [all|0|1|2|3|4]'); process.exit(2); }
const results = [];
for (const check of checks.filter(item => wanted === 'all' || String(item.level) === wanted)) {
  console.log(`\nR1 level ${check.level}: ${check.name}`);
  const started = Date.now(); let child, timer, temporary, timedOut = false, sawBlocked = false, sawFailure = false;
  try {
    temporary = await mkdtemp(path.join(os.tmpdir(), 'nodevision-r1-group-'));
    child = spawn(check.command, check.args, { cwd: root, env: { ...process.env, ...check.env, TMPDIR: temporary }, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' });
    const relay = destination => { let tail = ''; return chunk => {
      destination.write(chunk); const output = tail + chunk.toString();
      sawBlocked ||= /R1 BLOCKED:/.test(output); sawFailure ||= /R1 failed:/.test(output); tail = output.slice(-32);
    }; };
    child.stdout.on('data', relay(process.stdout)); child.stderr.on('data', relay(process.stderr));
    timer = setTimeout(() => { timedOut = true; try { if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') console.error(error); } }, check.timeoutMs || 300000);
    const result = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', (code, signal) => resolve({ code, signal })); });
    const status = classifyCampaignGroup({ timedOut, code:result.code, blockedExit:check.blockedExit, sawBlocked, sawFailure });
    results.push({ level: check.level, name: check.name, status, detail: timedOut ? 'timeout' : result.signal || `exit ${result.code}`, seconds: (Date.now() - started) / 1000 });
  } catch (error) { results.push({ level: check.level, name: check.name, status: error.code === 'ENOENT' ? 'BLOCKED' : 'FAIL', detail: error.code || error.message, seconds: (Date.now() - started) / 1000 }); }
  finally {
    clearTimeout(timer);
    if (temporary) try { await rm(temporary, { recursive:true, force:true, maxRetries:5, retryDelay:100 }); }
    catch (error) { results.push({ level:check.level, name:`${check.name} temporary cleanup`, status:'FAIL', detail:error.code || error.message, seconds:(Date.now() - started) / 1000 }); }
  }
}
if (wanted === 'all' || wanted === '3') results.push({ level: 3, name: 'complete registered-editor acceptance matrix', status: 'NOT IMPLEMENTED' });
if (wanted === 'all' || wanted === '4') results.push({ level: 4, name: 'reviewed visual baselines, extended lifecycle stress and optional platform matrix', status: 'INFO' });
console.log('\nR1 campaign results:');
for (const result of results) console.log(`${result.status} L${result.level} ${result.name}${result.detail ? ` (${result.detail}, ${result.seconds.toFixed(2)}s)` : ''}`);
process.exitCode = campaignExitCode(results);

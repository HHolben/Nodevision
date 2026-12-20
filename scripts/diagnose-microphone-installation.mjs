#!/usr/bin/env node
// Standalone, read-only microphone installation inventory. Node.js built-ins only.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('Usage: node diagnose-microphone-installation.mjs [--root NODEVISION_DIRECTORY] [--port 3000] [--json]\nRun from the installation root, or provide --root. Checks use only loopback and do not authenticate or create a recording session.');
  process.exit(0);
}
let root = process.cwd(), port = 3000, json = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--json') json = true;
  else if (args[i] === '--root' && args[i + 1]) root = path.resolve(args[++i]);
  else if (args[i] === '--port' && /^\d+$/.test(args[i + 1] || '')) port = Number(args[++i]);
  else { console.error('Invalid arguments. Use --help for usage.'); process.exit(2); }
}
if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('Port must be from 1 to 65535.'); process.exit(2); }
const seeds = [
  'package.json', 'package-lock.json', 'start-servers.js', 'ApplicationSystem/server.mjs',
  'ApplicationSystem/core/runtime.js', 'ApplicationSystem/core/trustedMicrophoneShellConfig.mjs',
  'ApplicationSystem/Instrumentation/BrowserMicrophoneOrigin.mjs',
  ...['BrowserMicrophoneRoutes.mjs', 'BrowserMicrophoneSessions.mjs', 'BrowserMicrophoneCompanion.mjs', 'MicrophoneAcquisitionUi.mjs', 'MicrophoneAuthorization.mjs', 'MicrophoneChannelMode.mjs', 'TrustedMicrophoneShell.mjs', 'app.mjs', 'index.html', 'app.css', 'trusted-shell/shell.js', 'trusted-shell/shell.css'].map(x => `ApplicationSystem/Instrumentation/browser-microphone/${x}`),
  ...['BrowserMicrophoneHandoff.mjs', 'BrowserMicrophoneRecordingCatalog.mjs', 'BrowserMicrophoneProvider.mjs', 'HandoffRecordingCatalog.mjs', 'MicrophonePcmAdapter.mjs', 'MicrophonePcmGraph.mjs', 'MicrophoneGraphWarmup.mjs', 'MicrophoneCapabilities.mjs', 'MicrophonePcmWorklet.js'].map(x => `ApplicationSystem/public/DeviceManagement/${x}`),
  ...['WavEditorRecording.mjs', 'WavRecordingControls.mjs', 'WavRecordingRegistry.mjs', 'WavRecordingEnvironment.mjs', 'WavReleasedImport.mjs'].map(x => `ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/${x}`),
  ...['ReviewedRecordingController.mjs', 'RecordingController.mjs', 'RecordingChannelMix.mjs', 'RecordingResample.mjs', 'RecordingEdit.mjs', 'RecordingHistory.mjs', 'ScopeWavConversion.mjs', 'Pcm16RecordingWriter.mjs', 'WavRecordingDocument.mjs', 'EncodeWav.mjs', 'WavFormat.mjs'].map(x => `ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/${x}`),
  'ApplicationSystem/Instrumentation/handoff/HandoffQueue.mjs', 'ApplicationSystem/Instrumentation/handoff/HandoffProposal.mjs'
];
let realRoot; try { realRoot = fs.realpathSync(root); } catch { realRoot = root; }
function read(rel) {
  try {
    const target = path.resolve(realRoot, rel);
    if (!target.startsWith(realRoot + path.sep) || fs.realpathSync(target) !== target) return null;
    return fs.readFileSync(target);
  } catch { return null; }
}
function git(...argv) {
  const p = spawnSync('git', ['--no-optional-locks', '-C', root, ...argv], { encoding: 'utf8', timeout: 5000, maxBuffer: 2 * 1024 * 1024, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }, stdio: ['ignore', 'pipe', 'ignore'] });
  return p.status === 0 ? p.stdout.trim() : null;
}
const inGit = git('rev-parse', '--is-inside-work-tree') === 'true';
// Follow literal static imports without executing installation code. A browser
// root import can map to a server route, so only count it when a public file
// really exists. Relative missing imports are definite missing components.
const appRoot = path.resolve(root, 'ApplicationSystem');
let realAppRoot; try { const candidate = fs.realpathSync(appRoot); realAppRoot = candidate === path.join(realRoot, 'ApplicationSystem') ? candidate : null; } catch { realAppRoot = null; }
const discovered = new Set(seeds), importedBy = new Map(), queue = seeds.filter(name => /^ApplicationSystem\/.*\.(?:m?js)$/.test(name));
const unresolvedBrowserImports = new Set(), blockedImports = new Set();
let truncated = false;
function safeModuleRead(name) {
  try {
    const target = fs.realpathSync(path.resolve(root, name));
    if (!realAppRoot || !target.startsWith(realAppRoot + path.sep) || target !== path.resolve(realRoot, name)) return null;
    const info = fs.statSync(target);
    if (!info.isFile() || info.size > 2 * 1024 * 1024) return null;
    return fs.readFileSync(target, 'utf8');
  } catch { return null; }
}
for (let index = 0; index < queue.length; index++) {
  if (index >= 3000) { truncated = true; break; }
  const importer = queue[index], source = safeModuleRead(importer);
  if (source === null) continue;
  const declarations = /^\s*(?:import\s+(?:(?:[\w$*,\s{}]+)\s+from\s*)?|export\s+(?:\*|\{[\w$*,\s]*\})\s+from\s*)['"]([^'"]+)['"]/gm;
  for (const match of source.matchAll(declarations)) {
    const specifier = match[1];
    if (!specifier.startsWith('./') && !specifier.startsWith('../') && !specifier.startsWith('/')) continue;
    const browserAbsolute = specifier.startsWith('/');
    const target = browserAbsolute ? path.resolve(appRoot, 'public', `.${specifier}`) : path.resolve(root, path.dirname(importer), specifier);
    if (!target.startsWith(appRoot + path.sep)) { blockedImports.add(importer); continue; }
    const name = path.relative(root, target).split(path.sep).join('/');
    if (!/\.(?:m?js|json)$/.test(name)) continue;
    const bytes = safeModuleRead(name);
    if (browserAbsolute && bytes === null) { unresolvedBrowserImports.add(name); continue; }
    if (bytes === null && fs.existsSync(target)) { blockedImports.add(name); continue; }
    if (!importedBy.has(name)) importedBy.set(name, importer);
    if (!discovered.has(name)) { discovered.add(name); if (/\.m?js$/.test(name) && bytes !== null) queue.push(name); }
  }
}
const allFiles = [...discovered].sort();
const tracked = inGit ? new Set((git('ls-files', '--', ...allFiles) || '').split('\n').filter(Boolean)) : null;
const changed = inGit ? new Set((git('diff', '--name-only', 'HEAD', '--', ...allFiles) || '').split('\n').filter(Boolean)) : null;
const files = Object.fromEntries(allFiles.map(name => {
  const bytes = read(name);
  return [name, { present: bytes !== null, sha256: bytes ? crypto.createHash('sha256').update(bytes).digest('hex') : null,
    tracked: tracked ? tracked.has(name) : null, modified: tracked?.has(name) ? changed.has(name) : null, required: true,
    importedBy: importedBy.get(name) || null }];
}));
// These modules were introduced after the first browser-microphone version.
// Absence is a failure only when installed code actually imports them.
const codeText = rel => read(rel)?.toString('utf8') || '';
const newerOptional = [
  ['ApplicationSystem/core/trustedMicrophoneShellConfig.mjs', ['ApplicationSystem/server.mjs', 'ApplicationSystem/core/runtime.js'], 'trustedMicrophoneShellConfig.mjs'],
  ['ApplicationSystem/Instrumentation/browser-microphone/MicrophoneChannelMode.mjs', ['ApplicationSystem/Instrumentation/browser-microphone/BrowserMicrophoneCompanion.mjs', 'ApplicationSystem/Instrumentation/browser-microphone/MicrophoneAcquisitionUi.mjs'], 'MicrophoneChannelMode.mjs'],
];
for (const [name, importers, needle] of newerOptional) files[name].required = importers.some(importer => codeText(importer).includes(needle));
let pkg = {}; try { pkg = JSON.parse(read('package.json')); } catch {}
let setting = 'absent', value;
const settings = read('ServerSettings/Instrumentation.json');
if (settings) {
  try { const config = JSON.parse(settings); value = config?.trustedMicrophoneShell; setting = value === undefined ? 'unset' : typeof value === 'boolean' ? value : 'invalid-type'; }
  catch { setting = 'invalid-json'; }
}
const shellEnv = process.env.NODEVISION_MICROPHONE_SHELL;
const envValue = shellEnv === undefined ? 'unset' : ['0', '1'].includes(shellEnv) ? shellEnv : 'other';
const enabled = envValue === '1' || (envValue !== '0' && value === true);
const configCode = read('ApplicationSystem/core/trustedMicrophoneShellConfig.mjs');
const serverCode = read('ApplicationSystem/server.mjs')?.toString('utf8') || '';
const legacyShellFlag = !configCode && /process\.env\.NODEVISION_MICROPHONE_SHELL\s*===\s*['"]1['"]/.test(serverCode);
const routes = read('ApplicationSystem/Instrumentation/browser-microphone/BrowserMicrophoneRoutes.mjs')?.toString('utf8') || '';
const requiredDependencies = ['esbuild', 'express'];
const requireFromRoot = createRequire(path.join(root, 'package.json'));
const dependencies = Object.fromEntries(requiredDependencies.map(name => {
  let installed = false; try { requireFromRoot.resolve(name); installed = true; } catch {}
  return [name, { declared: pkg.dependencies?.[name] || null, devDeclared: pkg.devDependencies?.[name] || null, installed }];
}));
function probe(method, route, document = false) {
  return new Promise(resolve => {
    const req = http.request({ hostname: '127.0.0.1', port, method, path: route, timeout: 2500, headers: { 'Cache-Control': 'no-store', ...(document ? { 'Sec-Fetch-Dest': 'document' } : {}) } }, res => {
      let body = ''; res.setEncoding('utf8'); res.on('data', data => { if (body.length < 2048) body += data.slice(0, 2048 - body.length); });
      const shellRedirect = res.statusCode === 303 && /^http:\/\/(?:localhost|127\.0\.0\.1):\d+\/launch\/[a-f0-9]{64}$/.test(res.headers.location || '');
      res.on('end', () => resolve({ reachable: true, status: res.statusCode, shellRedirect, guardedMicrophoneRoute: body.includes('Local authenticated workspace required.') }));
    });
    req.on('timeout', () => req.destroy()); req.on('error', () => resolve({ reachable: false, status: null, guardedMicrophoneRoute: false })); req.end();
  });
}
const [server, routeProbe] = await Promise.all([probe('HEAD', '/', true), probe('GET', '/api/instrumentation/browser-microphone/sessions/diagnostic/status')]);
// These commands consult local refs only; no fetch or remote URL is inspected.
const branch = inGit ? git('symbolic-ref', '--quiet', '--short', 'HEAD') : null;
const upstream = inGit ? git('rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{upstream}') : null;
const counts = upstream ? git('rev-list', '--left-right', '--count', 'HEAD...@{upstream}') : null;
const matches = counts?.match(/^(\d+)\s+(\d+)$/);
const result = {
  schema: 'nodevision-microphone-installation/1', nodeVersion: process.version, nodevisionVersion: pkg.version || null,
  source: { revision: inGit ? git('rev-parse', 'HEAD') : null, gitWorktreeAvailable: inGit, branch, upstream, ahead: matches ? Number(matches[1]) : null, behind: matches ? Number(matches[2]) : null,
    upstreamCaveat: 'Based only on the locally stored tracking ref; no network fetch was performed.' },
  startup: { startScript: pkg.scripts?.start === 'node start-servers.js' ? 'standard' : typeof pkg.scripts?.start === 'string' ? 'custom' : 'missing', shellEnvironment: envValue, installationShellSetting: setting,
    runtimeRootEnvironment: process.env.NODEVISION_ROOT ? (path.resolve(process.env.NODEVISION_ROOT) === root ? 'matches inspected installation' : 'differs from inspected installation') : 'unset',
    configurationSupportPresent: Boolean(configCode), legacyEnvironmentSupportPresent: legacyShellFlag,
    expectedMode: configCode ? (enabled ? 'single-tab' : 'separate-window') : legacyShellFlag ? (envValue === '1' ? 'single-tab' : 'separate-window') : 'unknown; shell configuration not recognized',
    caveat: 'Based on this process environment and installation setting. A running server may have been started with different environment or runtime options.' },
  dependencies, files,
  staticImportInventory: { scannedModules: Math.min(queue.length, 3000), truncated, blockedImports: [...blockedImports].sort(), unresolvedBrowserImports: [...unresolvedBrowserImports].sort(),
    caveat: 'Literal static imports only. Browser-root imports are included only if resolvable as files under ApplicationSystem/public; others can be server routes. Dynamic imports and generated assets are not exhaustively traced.' },
  routes: { sourceRegistersMicrophoneRoutes: /registerBrowserMicrophoneRoutes\s*\(\s*app/.test(serverCode), sourceDefinesSessions: routes.includes("'/api/instrumentation/browser-microphone/sessions'"),
    loopbackPort: port, serverReachable: server.reachable, serverHeadStatus: server.status, runningMode: server.reachable ? (server.shellRedirect ? 'single-tab redirect detected' : 'no single-tab redirect detected; mode not proven') : 'server unavailable',
    guardedSessionStatusRouteResponded: routeProbe.guardedMicrophoneRoute, sessionProbeStatus: routeProbe.status,
    caveat: 'A guarded response confirms that this route answered without credentials. Other responses do not prove that routes are absent or that the running server uses these files.' },
  findings: []
};
const missing = Object.entries(files).filter(([, f]) => f.required && !f.present).map(([name]) => name);
if (missing.length) result.findings.push(`Missing ${missing.length} expected file(s); see files for exact paths.`);
for (const [name, dep] of Object.entries(dependencies)) if (!dep.installed) result.findings.push(`Required runtime dependency ${name} is not resolvable from the installation.`);
if (!dependencies.esbuild.declared && dependencies.esbuild.devDeclared) result.findings.push('esbuild is declared only as a development dependency, but the microphone origin requires it at runtime; production-only dependency installs can omit it.');
if (!result.routes.sourceRegistersMicrophoneRoutes || !result.routes.sourceDefinesSessions) result.findings.push('Microphone route registration could not be verified in source.');
if (truncated || blockedImports.size) result.findings.push('Static import inventory was incomplete; see staticImportInventory.');
if (configCode && ['invalid-json', 'invalid-type'].includes(setting)) result.findings.push('The microphone setting is invalid and is ignored by supported startup.');
if (!server.reachable) result.findings.push('No server responded on the selected loopback port.');
if (json) console.log(JSON.stringify(result, null, 2));
else {
  console.log(`Nodevision microphone installation diagnostic\nNode.js: ${result.nodeVersion}\nNodevision version: ${result.nodevisionVersion || 'not declared'}\nSource revision: ${result.source.revision || 'unavailable'}\nBranch: ${branch || 'unavailable or detached'}; upstream: ${upstream || 'unavailable'}; ahead: ${result.source.ahead ?? 'unknown'}; behind: ${result.source.behind ?? 'unknown'}\n${result.source.upstreamCaveat}\nExpected startup mode: ${result.startup.expectedMode}\nShell environment: ${envValue}; installation setting: ${setting}\n${result.startup.caveat}`);
  console.log(`Server: ${server.reachable ? `responded on 127.0.0.1:${port} (HTTP ${server.status})` : `not reachable on 127.0.0.1:${port}`}\nRunning mode: ${result.routes.runningMode}\nGuarded microphone route: ${routeProbe.guardedMicrophoneRoute ? 'confirmed' : `not confirmed (HTTP ${routeProbe.status ?? 'unavailable'})`}\n${result.routes.caveat}`);
  console.log('Dependencies:'); for (const [name, dep] of Object.entries(dependencies)) console.log(`  ${name}: ${dep.installed ? 'resolvable' : 'MISSING'} (runtime ${dep.declared || 'not declared'}, dev ${dep.devDeclared || 'not declared'})`);
  console.log('Files (SHA-256, Git state):'); for (const [name, info] of Object.entries(files)) console.log(`  ${name}: ${info.present ? info.sha256 : info.required ? 'MISSING' : 'not present (optional in this revision)'}; ${info.tracked === null ? 'Git unavailable' : info.tracked ? info.modified ? 'tracked, modified' : 'tracked, unchanged' : 'untracked'}`);
  console.log(`Findings: ${result.findings.length ? '\n  ' + result.findings.join('\n  ') : 'no missing expected files or dependencies detected.'}`);
}

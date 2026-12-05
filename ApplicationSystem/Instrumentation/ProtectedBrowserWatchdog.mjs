// Nodevision/ApplicationSystem/Instrumentation/ProtectedBrowserWatchdog.mjs
// This child owns Chromium and its temporary profile and terminates them if its launcher disconnects.

import { spawn } from 'node:child_process';
import { lstat, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';

const profile = process.argv[2], marker = process.argv[3], profileBase = process.argv[4], rootIdentity = process.argv[5];
let browser, finished = false, stopping = false;
const send = message => { if (process.connected) process.send(message); };
function signalBrowser(signal) {
  if (!browser?.pid) return;
  try { if (process.platform !== 'win32') process.kill(-browser.pid, signal); else browser.kill(signal); }
  catch (error) { if (error.code !== 'ESRCH') throw error; }
}
async function finish(result) {
  if (finished) return; finished = true;
  try {
    if (typeof profile !== 'string' || typeof marker !== 'string' || !/^[a-f0-9]{64}$/.test(marker) || typeof profileBase !== 'string' || dirname(resolve(profile)) !== resolve(profileBase) || (!rootIdentity && resolve(profileBase) !== resolve(tmpdir())) || !/^nodevision-instrumentation-[A-Za-z0-9]{6}$/.test(basename(profile))) throw Error('Temporary profile ownership could not be verified');
    if (rootIdentity) { const root = await lstat(profileBase, { bigint: true }); if (!root.isDirectory() || root.isSymbolicLink() || `${root.dev}:${root.ino}` !== rootIdentity) throw Error('Private profile root changed during launch'); }
    if (await readFile(join(profile, '.nodevision-owned'), 'utf8') !== marker) throw Error('Temporary profile ownership could not be verified');
    if (stopping && process.platform !== 'win32') { signalBrowser('SIGKILL'); await new Promise(resolve => setTimeout(resolve, 200)); }
    await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
  catch (error) { result.cleanupError = String(error?.message || error); }
  send({ type: 'closed', ...result });
  if (process.connected) process.disconnect();
}
function stop() {
  if (stopping || finished) return; stopping = true;
  if (!browser || browser.exitCode !== null || browser.signalCode !== null) { finish({ code: null, signal: null }); return; }
  signalBrowser('SIGTERM'); const timer = setTimeout(() => signalBrowser('SIGKILL'), 5000); timer.unref();
  browser.once('exit', () => clearTimeout(timer));
}
process.on('disconnect', stop);
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop);
process.once('message', message => {
  if (!message || typeof message.browser !== 'string' || !Array.isArray(message.args)) { finish({ error: 'Invalid browser launch' }); return; }
  browser = spawn(message.browser, message.args, { stdio: 'ignore', detached: process.platform !== 'win32' });
  browser.once('spawn', () => send({ type: 'started', pid: browser.pid }));
  browser.once('error', error => finish({ error: String(error?.message || error) }));
  browser.once('exit', (code, signal) => finish({ code, signal }));
  if (!process.connected) stop();
});
process.on('message', message => { if (message?.type === 'stop') stop(); });
if (!process.connected) stop();

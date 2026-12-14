// Nodevision/ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs
// This module owns a disposable Chromium profile, protected server, and browser process as one launch lifecycle.

import { fork } from 'node:child_process';
import { lstat, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startProtectedInstrumentationServer } from './ProtectedInstrumentationServer.mjs';

export async function launchProtectedBrowser({ browser = 'chromium', browserArguments = [], serverPort = 0, allowMicrophone = false, prebuilt = false, profileRoot, recordingDirectory, fakeUsbTmcOsWorker = false, privateBootstrap = false, childEnvironment } = {}) {
  if (typeof privateBootstrap !== 'boolean' || (privateBootstrap && !profileRoot) || (childEnvironment !== undefined && (!childEnvironment || typeof childEnvironment !== 'object' || Array.isArray(childEnvironment)))) throw TypeError('Invalid protected browser launch configuration.');
  let profileBase = tmpdir(), rootIdentity = '';
  if (profileRoot !== undefined) {
    if (typeof profileRoot !== 'string' || !isAbsolute(profileRoot) || typeof process.getuid !== 'function') throw Error('An absolute private profile root is required.');
    profileBase = resolve(profileRoot); const root = await lstat(profileBase, { bigint: true });
    if (!root.isDirectory() || root.isSymbolicLink() || root.uid !== BigInt(process.getuid()) || (root.mode & 0o077n) || await realpath(profileBase) !== profileBase) throw Error('Profile root must be a private, owned directory without symbolic links.');
    rootIdentity = `${root.dev}:${root.ino}`;
  }
  const profile = await mkdtemp(join(profileBase, 'nodevision-instrumentation-'));
  const marker = randomBytes(32).toString('hex');
  let server, watchdog;
  try {
    await writeFile(join(profile, '.nodevision-owned'), marker, { flag: 'wx', mode: 0o600 });
    server = await startProtectedInstrumentationServer({ port: serverPort, allowMicrophone, prebuilt, recordingDirectory, fakeUsbTmcOsWorker, privateBootstrap });
    let appUrl = server.launchUrl;
    if (privateBootstrap) {
      const path = join(profile, 'nodevision-launch.html');
      await writeFile(path, `<!doctype html><meta http-equiv="refresh" content="0;url=${server.launchUrl}">`, { flag: 'wx', mode: 0o600 });
      appUrl = pathToFileURL(path).href;
    }
    watchdog = fork(fileURLToPath(new URL('./ProtectedBrowserWatchdog.mjs', import.meta.url)), [profile, marker, profileBase, rootIdentity], { stdio: ['ignore', 'ignore', 'ignore', 'ipc'], ...(childEnvironment ? { env: childEnvironment } : {}) });
    let startedResolve, startedReject, closedResolve, closedReject, closedMessage = false;
    const started = new Promise((resolve, reject) => { startedResolve = resolve; startedReject = reject; });
    const closed = new Promise((resolve, reject) => { closedResolve = resolve; closedReject = reject; });
    watchdog.on('message', message => {
      if (message.type === 'started') startedResolve(message.pid);
      if (message.type === 'closed') { closedMessage = true; if (message.error || message.cleanupError) { const error = Error(message.error || message.cleanupError); startedReject(error); closedReject(error); } else closedResolve({ code: message.code, signal: message.signal }); }
    });
    watchdog.once('error', error => { startedReject(error); closedReject(error); });
    watchdog.once('exit', () => { if (!closedMessage) { const error = Error('Protected browser watchdog exited unexpectedly'); startedReject(error); closedReject(error); } });
    closed.catch(() => {});
    watchdog.send({ browser, args: [`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', ...browserArguments, `--app=${appUrl}`] });
    const pid = await started;
    const done = closed.finally(() => server.close());
    async function close() { if (watchdog.connected) watchdog.send({ type: 'stop' }); return done; }
    return Object.freeze({ done, close, profile, url: server.url, launchUrl: server.launchUrl, pid });
  } catch (error) {
    if (watchdog?.connected) watchdog.disconnect();
    await server?.close();
    try {
      if (rootIdentity) { const root = await lstat(profileBase, { bigint: true }); if (!root.isDirectory() || root.isSymbolicLink() || `${root.dev}:${root.ino}` !== rootIdentity) throw Error('Private profile root changed during launch'); }
      await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    } catch (cleanupError) { throw new AggregateError([error, cleanupError], 'Launch failed; temporary profile cleanup could not be verified.'); }
    throw error;
  }
}

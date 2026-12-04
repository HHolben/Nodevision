// Nodevision/ApplicationSystem/HostExecution/BubblewrapPolicy.mjs
// This module defines the shared, fail-closed namespace baseline for authored-code runtimes.

export function authoredBubblewrapArgs({ workPath, workMount, extra = [] }) {
  if (process.platform !== 'linux') throw new Error('Bubblewrap authored execution requires Linux.');
  if (typeof workPath !== 'string' || !workPath.startsWith('/') || !/^\/[a-z]+$/.test(workMount)) throw new Error('Invalid authored runtime workspace.');
  return ['--unshare-user', '--unshare-pid', '--unshare-net', '--unshare-ipc', '--unshare-uts',
    '--die-with-parent', '--new-session', '--cap-drop', 'ALL', '--clearenv',
    '--setenv', 'PATH', '/usr/bin:/bin', '--setenv', 'HOME', workMount, '--setenv', 'LANG', 'C.UTF-8',
    '--ro-bind', '/usr', '/usr', '--ro-bind-try', '/bin', '/bin', '--ro-bind-try', '/lib', '/lib', '--ro-bind-try', '/lib64', '/lib64',
    '--ro-bind-try', '/etc/alternatives', '/etc/alternatives', '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp',
    '--bind', workPath, workMount, '--chdir', workMount, ...extra];
}

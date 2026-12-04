// Nodevision/ApplicationSystem/PreviewRuntime/bubblewrapPreview.mjs
// This module builds a fail-closed Linux namespace invocation for a staged preview job.

import path from 'node:path';
import { authoredBubblewrapArgs } from '../HostExecution/BubblewrapPolicy.mjs';

export function bubblewrapPreviewCommand({ cmd, args, cwd, workspaceExecutable = false }) {
  if (process.platform !== 'linux') throw Error('Bubblewrap preview requires Linux.');
  let program = String(cmd);
  if (workspaceExecutable && path.isAbsolute(program) && path.dirname(program) === cwd) program = `/work/${path.basename(program)}`;
  if (!/^(?:[A-Za-z0-9_+.-]+|\/(?:usr\/bin|bin|work)\/[A-Za-z0-9_+.-]+)$/.test(program)) {
    throw Error('Bubblewrap preview tools must be system commands in /usr/bin or /bin.');
  }
  const mapped = args.map(arg => {
    if (!path.isAbsolute(arg)) return arg;
    const relative = path.relative(cwd, arg);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw Error('Preview argument is outside the staged workspace.');
    return `/work/${relative}`;
  });
  return {
    cmd: 'bwrap',
    args: [...authoredBubblewrapArgs({ workPath: cwd, workMount: '/work' }), '--', program, ...mapped],
    cwd: undefined,
    env: { PATH: '/usr/bin:/bin' },
  };
}

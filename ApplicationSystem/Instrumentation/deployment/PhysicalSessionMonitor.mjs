// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalSessionMonitor.mjs
// Fail closed when the operating system reports a login-state change or monitor failure.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const helper = fileURLToPath(new URL('./PhysicalSessionMonitor.py', import.meta.url));
export async function watchPhysicalSession(invalidate, { launch = spawn } = {}) {
  if (typeof invalidate !== 'function') throw TypeError('A session invalidation handler is required.');
  const child = launch('/usr/bin/python3', ['-I', helper], { env: { PATH: '/usr/bin:/bin', LANG: 'C' }, stdio: ['ignore', 'pipe', 'ignore'] });
  let ready = false, closed = false, failed = false, buffer = '', settle;
  const started = new Promise((resolve, reject) => { settle = { resolve, reject }; });
  const fail = () => {
    if (closed || failed) return;
    failed = true;
    try { if (!ready) settle.reject(Error('Login-state monitor unavailable.')); else invalidate(); }
    finally { child.kill(); }
  };
  child.once('error', fail); child.once('exit', fail);
  child.stdout.once('end', fail); child.stdout.once('error', fail);
  child.stdout.on('data', data => {
    if (closed || failed) return;
    buffer += data.toString('utf8');
    if (buffer.length > 4096) { fail(); child.kill(); return; }
    for (let end; (end = buffer.indexOf('\n')) !== -1;) {
      const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
      if (!ready && line === 'ready') { ready = true; settle.resolve(); }
      else if (ready && line === 'change') invalidate();
      else { fail(); child.kill(); return; }
    }
  });
  const timeout = setTimeout(() => { fail(); child.kill(); }, 5000); timeout.unref?.();
  try { await started; } catch (error) { closed = true; child.kill(); throw error; } finally { clearTimeout(timeout); }
  return () => { if (closed) return; closed = true; child.kill(); };
}

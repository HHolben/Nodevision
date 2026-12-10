// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalLogindSession.mjs
// Resolve the launcher's own logind session using a fixed trusted helper.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const execute = promisify(execFile);
export function validatePhysicalLogindSession(value, uid) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).sort().join(',') !== 'active,class,remote,seat,sessionId,type,uid' ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(value.sessionId || '') || value.uid !== uid || value.type !== 'wayland' || value.class !== 'user' || value.seat !== 'seat0' || value.active !== 1 || value.remote !== 0) throw Error('An active local seat0 Wayland session for the protected identity is required.');
  return Object.freeze({ ...value });
}
export async function inspectPhysicalLogindSession(uid) {
  if (!Number.isSafeInteger(uid) || uid < 1) throw TypeError('A protected non-root identity is required.');
  const helper = fileURLToPath(new URL('./PhysicalLogindProbe.py', import.meta.url));
  const result = await execute('/usr/bin/python3', ['-I', helper], { env: { PATH: '/usr/bin:/bin', LANG: 'C' }, timeout: 5000, maxBuffer: 4096 });
  let value; try { value = JSON.parse(result.stdout); } catch { throw Error('Logind session observation is invalid.'); }
  return validatePhysicalLogindSession(value, uid);
}

// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/metadata.mjs
// This module invokes the confined Linux metadata helper with an already opened file descriptor. It keeps platform-specific access control and extended-attribute handling out of the portable persistence coordinator.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const helper = fileURLToPath(new URL('./metadata.py', import.meta.url));
const unavailable = () => Object.assign(Error('Cannot preserve document access controls or extended attributes; check filesystem support and permissions'), { code: 'PERSISTENCE_METADATA_UNAVAILABLE' });

// Inherit only the target file descriptor; metadata travels over private pipes.
function run(operation, handle, value) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.NV_PERSISTENCE_PYTHON || 'python3', [helper, operation], { stdio: ['pipe', 'pipe', 'inherit', handle.fd] });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.on('error', () => reject(unavailable()));
    child.stdin.on('error', () => {});
    child.on('close', code => {
      if (code !== 0) return reject(unavailable());
      try { resolve(operation === 'read' || operation === 'backup-read' ? JSON.parse(output) : undefined); }
      catch { reject(unavailable()); }
    });
    child.stdin.end(value === undefined ? '' : JSON.stringify(value));
  });
}

export const readMetadata = handle => run('read', handle);
export const applyMetadata = (handle, value) => run('apply', handle, value);
export const writeBackupMetadata = (handle, value) => run('backup-write', handle, value);
export const readBackupMetadata = handle => run('backup-read', handle);

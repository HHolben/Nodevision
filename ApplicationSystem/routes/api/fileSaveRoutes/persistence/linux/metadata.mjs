// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/metadata.mjs
// Pass only an opened descriptor to the helper; keep values out of diagnostics.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const helper = fileURLToPath(new URL('./metadata.py', import.meta.url));
const messages = {
  xattr_enumeration: 'Cannot inspect document extended attributes; check filesystem support and access.',
  xattr: 'Cannot preserve document extended attributes; check filesystem support and access.',
  acl: 'Cannot preserve document access controls; check ACL support and permissions.',
  security_label: 'Cannot preserve the document security label on the replacement file; check the directory security policy.',
  unsupported_metadata: 'The document has security or system metadata that cannot be safely preserved.',
  unsupported_filesystem: 'The filesystem cannot preserve the document metadata.',
  metadata_mismatch: 'The filesystem did not retain the document metadata; the original was not replaced.',
  backup_metadata: 'Cannot store or read recovery metadata; check extended attribute support and permissions.',
};
function unavailable(details = {}) {
  const { operation, reason, osCode } = details;
  return Object.assign(Error(messages[reason] || 'Cannot preserve document metadata; check filesystem support and permissions.'),
    { code: 'PERSISTENCE_METADATA_UNAVAILABLE', operation, reason, osCode });
}

function run(operation, handle, value) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.NV_PERSISTENCE_PYTHON || 'python3', [helper, operation], { stdio: ['pipe', 'pipe', 'pipe', handle.fd] });
    let output = '', stderr = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-4096); });
    child.on('error', error => reject(unavailable({ operation: 'spawn_helper', reason: 'helper_start', osCode: error.code })));
    child.stdin.on('error', () => {});
    child.on('close', code => {
      if (code !== 0) {
        let details; try { details = JSON.parse(stderr); } catch { details = { operation: 'helper_exit', reason: 'helper_failure' }; }
        return reject(unavailable(details));
      }
      try { resolve(operation === 'read' || operation === 'backup-read' ? JSON.parse(output) : undefined); }
      catch { reject(unavailable({ operation: 'parse_helper', reason: 'helper_failure' })); }
    });
    child.stdin.end(value === undefined ? '' : JSON.stringify(value));
  });
}
export const readMetadata = handle => run('read', handle);
export const applyMetadata = (handle, value) => run('apply', handle, value);
export const writeBackupMetadata = (handle, value) => run('backup-write', handle, value);
export const readBackupMetadata = handle => run('backup-read', handle);

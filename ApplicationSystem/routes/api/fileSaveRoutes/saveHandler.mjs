// Nodevision/ApplicationSystem/routes/api/fileSaveRoutes/saveHandler.mjs
// This module handles Notebook save requests, coordinating payload validation, revision checks, backups, and document replacement while preserving the route's authorization policy.
import { saveNotebookDocument, recoverNotebookDocument } from './persistence/service.mjs';
import { validateSvgSavePayload } from './svgSaveGuard.js';
import { validateSaveSourcePath } from './saveSourceGuard.js';
import { rejectIfLanWriteDenied } from '../lanCooperationRoutes.js';
import { createHash } from 'node:crypto';

// Log only bounded operational details, never document paths or attribute values.
function metadataFailure(res, error) {
  console.error('Notebook persistence metadata failure:', { operation: error.operation, reason: error.reason, osCode: error.osCode });
  return res.status(409).json({ error: error.message, code: error.code, reason: error.reason });
}

// Keep each server-managed save's validation and backup inside its write lock.
export function createSaveHandler(ctx) {
  const NOTEBOOK_ROOT = ctx.notebookDir;
  const USER_SETTINGS_ROOT = ctx.userSettingsDir;
  return async (req, res) => {
    if (await rejectIfLanWriteDenied(req, res, ctx)) return;

    // Permit revision calculation on trusted HTTP LAN connections without Web Crypto.
    if (typeof req.body?.revisionBytes === 'string') {
      const bytes = Buffer.from(req.body.revisionBytes, 'base64');
      return res.json({ success: true, revision: createHash('sha256').update(bytes).digest('hex') });
    }

    // Recovery uses the same authenticated and LAN-authorized save route.
    if (req.body?.restoreBackup !== undefined) {
      try {
        const result = await recoverNotebookDocument({ notebookRoot: NOTEBOOK_ROOT, userSettingsRoot: USER_SETTINGS_ROOT, relativePath: req.body.path, backupRelativePath: req.body.restoreBackup, allowLegacy: req.body.allowLegacy === true, expectedSha256: req.body.expectedSha256 });
        return res.json({ success: true, ...result });
      } catch (error) {
        if (error.code === 'PERSISTENCE_ISOLATION_UNAVAILABLE') { console.error('Notebook persistence worker failure:', error.message); return res.status(503).json({ error: 'Notebook persistence worker unavailable; check server diagnostics.', code: error.code }); }
        if (error.code === 'PERSISTENCE_METADATA_UNAVAILABLE') return metadataFailure(res, error);
        if (error.code === 'PERSISTENCE_COMMIT_UNCERTAIN') { console.error('Notebook persistence commit uncertain:', { operation: error.operation, osCode: error.osCode }); return res.status(500).json({ error: error.message, code: error.code }); }
        if (['PERSISTENCE_BACKUP_INVALID', 'PERSISTENCE_LEGACY_BACKUP', 'PERSISTENCE_METADATA_UNAVAILABLE', 'PERSISTENCE_DIRECTORY_MOVED', 'REVISION_CONFLICT'].includes(error.code)) return res.status(409).json({ error: error.message, code: error.code });
        return res.status(400).json({ error: 'Unable to recover the requested backup.' });
      }
    }

    const {
      path: relativePath,
      content,
      encoding = 'utf8',
      mimeType,
      bom = false,
      sourcePath,
      editorKind
    } = req.body;

    if (!relativePath) {
      return res.status(400).json({ error: "File path is required" });
    }
    if (content === undefined) {
      return res.status(400).json({ error: "File content is required" });
    }

    const sourceValidation = validateSaveSourcePath({ relativePath, sourcePath });
    if (!sourceValidation.ok) {
      return res.status(409).json({
        error: sourceValidation.error,
        code: sourceValidation.code,
        sourcePath: sourceValidation.sourcePath,
        targetPath: sourceValidation.targetPath,
      });
    }

    const svgValidation = validateSvgSavePayload({ relativePath, content, encoding });
    if (!svgValidation.ok) {
      return res.status(400).json({
        error: svgValidation.error,
        code: svgValidation.code,
      });
    }

    try {
      const backup = await saveNotebookDocument({
        notebookRoot: NOTEBOOK_ROOT, userSettingsRoot: USER_SETTINGS_ROOT, relativePath,
        content, encoding, bom, editorKind, expectedSha256: req.body.expectedSha256,
      });

      res.json({
        success: true,
        path: relativePath,
        backupCreated: Boolean(backup.backupPath),
        backupFolder: backup.backupPath ? backup.backupFolder : null,
        backupPath: backup.backupRelativePath || null,
        revision: backup.revision,
      });
    } catch (err) {
      if (err?.htmlValidation) return res.status(409).json({ error: err.message, code: err.code });
      if (err?.code === 'PERSISTENCE_ISOLATION_UNAVAILABLE') { console.error('Notebook persistence worker failure:', err.message); return res.status(503).json({ error: 'Notebook persistence worker unavailable; check server diagnostics.', code: err.code }); }
      if (err?.code === 'PERSISTENCE_DIRECTORY_MOVED') return res.status(409).json({ error: err.message, code: err.code });
      if (err?.code === 'PERSISTENCE_METADATA_UNAVAILABLE') return metadataFailure(res, err);
      if (err?.code === 'PERSISTENCE_COMMIT_UNCERTAIN') { console.error('Notebook persistence commit uncertain:', { operation: err.operation, osCode: err.osCode }); return res.status(500).json({ error: err.message, code: err.code }); }
      if (['EACCES', 'EPERM'].includes(err?.code)) { console.error('Notebook persistence permission failure:', { code: err.code }); return res.status(403).json({ error: 'Cannot save the document; check filesystem permissions and server diagnostics.', code: 'PERSISTENCE_PERMISSION_DENIED' }); }
      if (err?.code === "REVISION_CONFLICT") return res.status(409).json({error:err.message,code:err.code});
      if (err?.code === "UNSUPPORTED_ENCODING") {
        return res.status(400).json({ error: err.message });
      }
      console.error("Error saving file:", err);
      res.status(500).json({ error: "Error saving file" });
    }
  };

}

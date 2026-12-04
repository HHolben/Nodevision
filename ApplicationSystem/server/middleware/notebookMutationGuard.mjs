// Nodevision/ApplicationSystem/server/middleware/notebookMutationGuard.mjs
// Guard the legacy Notebook mutation routes before any dynamically loaded router handles them.

import { requireHardwareEndpointIdentity, requireHardwareSameOrigin, requireSameOriginRequest } from './hardwareEndpointGuard.mjs';
import { rejectIfLanWriteDenied } from '../../routes/api/lanCooperationRoutes.js';

export const notebookMutationPaths = [
  '/api/terrain-map/save', '/api/save', '/api/notebook-backup-settings', '/api/create',
  '/api/create-directory', '/api/delete', '/api/rename', '/api/copy', '/api/cut', '/api/move'
];

export function installNotebookMutationGuards(app, ctx, denyWrite = rejectIfLanWriteDenied) {
  app.post(notebookMutationPaths, requireHardwareEndpointIdentity, requireHardwareSameOrigin, async (req, res, next) => {
    if (!await denyWrite(req, res, ctx)) next();
  });
  app.post(['/api/file/upload-binary', '/api/upload-image'], requireHardwareEndpointIdentity, requireSameOriginRequest, async (req, res, next) => {
    if (!await denyWrite(req, res, ctx)) next();
  });
}

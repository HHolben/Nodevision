// Nodevision/ApplicationSystem/public/ToolbarCallbacks/file/saveFile/FamilyBinarySave.mjs
// Dispatch a replacement editor's save to its owning session and report failures without clearing its dirty state.
import { notifyFileSaved, reportSaveFailure, sameSavePath } from './utils.mjs';

export async function saveFamilyBinary(binary, requestedPath, options) {
  if (requestedPath && !sameSavePath(requestedPath, binary.filePath)) return false;
  try { return await binary.save() ? notifyFileSaved(binary.filePath) : false; }
  catch (error) {
    if (options?.throwOnError) throw error;
    reportSaveFailure(binary.filePath, error);
    return false;
  }
}

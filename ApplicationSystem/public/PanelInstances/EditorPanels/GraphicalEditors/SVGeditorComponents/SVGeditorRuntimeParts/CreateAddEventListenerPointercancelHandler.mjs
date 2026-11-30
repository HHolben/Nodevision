// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/SVGeditorComponents/SVGeditorRuntimeParts/CreateAddEventListenerPointercancelHandler.mjs
// This module implements create Add Event Listener Pointercancel Handler behavior for the SVGeditorRuntime feature. Its dependencies and instance state are supplied explicitly so other editor instances remain independent.

import { saveSvgRequest } from "../../../../../FileInterop/SvgSaveRecovery.mjs";
import { clearSvgMarquee } from "./ClearSvgMarquee.mjs";

import { toSvgPoint } from "../svgDom.mjs";
import { resolveEditorHookSavePath } from "./ParseEditableSvgRoot.mjs";
import { documentRevision, sameDocumentPath } from '/utils/documentRevision.mjs';
import { createGraphicalReload } from '/utils/reloadGraphicalDocument.mjs';

// Create Add Event Listener Pointercancel Handler operations.
export function createAddEventListenerPointercancelHandler(owner) {
  return e => {
    clearSvgMarquee(owner.svgSession, e.pointerId);
    if (owner.svgSession.toolState.mode === "line") owner.svgSession.cancelLineToolAndDeletePlaced();
    owner.svgSession.quickMenu.cancelLongPress();
    owner.svgSession.cancelEyedropperHold();
    if (owner.svgSession.toolState.mode === "freehand" && owner.svgSession.freehandStrokeState?.pointerId === e.pointerId) {
      owner.svgSession.cancelFreehandStroke();
      try {
        owner.svgSession.svgRoot.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore unsupported pointer capture errors.
      }
      return;
    }
    if (owner.svgSession.toolState.mode === "sketch") {
      const endRoot = toSvgPoint(owner.svgSession.svgRoot, e.clientX, e.clientY);
      if (!owner.svgSession.sketchController.onPointerUp(e, endRoot)) return;
      owner.svgSession.toolState.drawing = owner.svgSession.sketchController.isDrawing();
      try {
        owner.svgSession.svgRoot.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore unsupported pointer capture errors.
      }
      return;
    }
    if ((owner.svgSession.toolState.mode === "circle" || owner.svgSession.toolState.mode === "arc") && owner.svgSession.shapeToolState.active) {
      owner.svgSession.cancelShapeTool();
      return;
    }
    if (owner.svgSession.rotateState && owner.svgSession.rotateState.pointerId === e.pointerId) {
      const commitOnRelease = owner.svgSession.rotateState.commitOnRelease;
      const wasPendingRotateDrag = Boolean(owner.svgSession.rotateState.command);
      owner.svgSession.rotateState = null;
      try {
        owner.svgSession.svgRoot.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore unsupported pointer capture errors.
      }
      if (wasPendingRotateDrag && owner.svgSession.pendingRotateCommand) {
        if (commitOnRelease) owner.svgSession.cancelPendingRotationCommand();
        else owner.svgSession.updatePendingRotationStatus("Rotate preview ready; Enter commits, Esc cancels");
      }
      return;
    }
    if (!owner.svgSession.toolState.drawing) return;
    owner.svgSession.toolState.drawing = false;
    owner.svgSession.toolState.tempShape = null;
    owner.svgSession.toolState.startPoint = null;
    try {
      owner.svgSession.svgRoot.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore unsupported pointer capture errors.
    }
  };
}

export function createSaveWYSIWYGFileHandler(owner) {
  return async path => {
    const targetPath = resolveEditorHookSavePath("SVG Editor", owner.filePath, path);
    const content = owner.svgSession.serializeSvgForSave();
    if (owner.svgSession.diskRevision === undefined) throw Error('SVG source revision is unavailable; reopen the document before saving.');
    const nextRevision = await documentRevision(new TextEncoder().encode(content));
    const result = await saveSvgRequest({ path: targetPath, sourcePath: owner.filePath, content, expectedSha256: sameDocumentPath(targetPath, owner.filePath) ? owner.svgSession.diskRevision : null }, { onReload: createGraphicalReload(owner.filePath, () => owner.svgSession.svgRoot) });
    if (!result) {
      owner.svgSession.markDocumentDirty(true);
      owner.svgSession.setStatus("Save failed: SVG exceeds the request size limit. Download a backup or keep editing.");
      return false;
    }
    if (result.savedCopy || result.reloaded) return false;
    if (sameDocumentPath(targetPath, owner.filePath)) owner.svgSession.diskRevision = nextRevision;
    if (content !== owner.svgSession.serializeSvgForSave()) return false;
    owner.svgSession.markDocumentDirty(false);
    owner.svgSession.setStatus("Saved: " + targetPath);
    return true;
  };
}

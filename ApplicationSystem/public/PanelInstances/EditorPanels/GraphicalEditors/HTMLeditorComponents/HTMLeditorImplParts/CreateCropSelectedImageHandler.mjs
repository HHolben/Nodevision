// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HTMLeditorImplParts/CreateCropSelectedImageHandler.mjs
// This module implements create Crop Selected Image Handler behavior for the HTMLeditorImpl feature. Its dependencies and instance state are supplied explicitly so other editor instances remain independent.

import { openCropModalForImage } from "./UpdateImageTextStateFromSelection.mjs";
import { parseDataUrl } from "./PickLocalImageFile.mjs";
import { encodeNotebookUrl, inferExtensionFromPath, sourceFromNotebookPath } from "./IsVirtualEditorPath.mjs";
import { documentRevision, saveDocumentRevision } from "/utils/documentRevision.mjs";
import { buildImageContextFromElement } from "./BuildImageContextFromElement.mjs";
import { updateSelectedImageState } from "./UpdateSelectedImageState.mjs";
import { markSelectedImage } from "./GetImageEditorDescriptor.mjs";
import { markHtmlEditorDirty } from "./EnsureHTMLLayoutStyles.mjs";

// Create Crop Selected Image Handler operations.
export function createCropSelectedImageHandler(owner) {
  return async () => {
    const context = window.NodevisionState?.activeHtmlImageContext;
    if (!context?.element) {
      alert("Select an image first.");
      return;
    }
    let croppedDataUrl = null;
    const extension = inferExtensionFromPath(context.linkedNotebookPath || "");
    const outputMime = {png:"image/png", jpg:"image/jpeg", jpeg:"image/jpeg", webp:"image/webp"}[extension] || "image/png";
    let revision = null, objectUrl = null;
    try {
      let source = context.element.src;
      if (context.linkedNotebookPath) {
        const response = await fetch(encodeNotebookUrl(context.linkedNotebookPath), {cache:"no-store"});
        if (!response.ok) throw Error(`Image load failed (HTTP ${response.status}).`);
        const bytes = await response.arrayBuffer();
        revision = await documentRevision(bytes);
        objectUrl = URL.createObjectURL(new Blob([bytes], {type:response.headers.get("content-type") || "application/octet-stream"}));
        source = objectUrl;
      }
      croppedDataUrl = await openCropModalForImage(source, {outputMime});
    } catch (err) {
      alert(`Crop failed: ${err.message}`);
      return;
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }
    if (!croppedDataUrl) return;
    if (context.linkedNotebookPath) {
      const mode = prompt("Save cropped result:\n1) Overwrite linked Notebook image\n2) Keep inline in this document", "1");
      if (String(mode || "").trim() === "1") {
        try {
          if (!owner.wysiwyg.isConnected || !owner.wysiwyg.contains(context.element) || window.__nvActiveHtmlEditorContext?.editorElement !== owner.wysiwyg) throw Error("The original image editor is no longer active.");
          const image = parseDataUrl(croppedDataUrl);
          if (!image) throw Error("The cropped image could not be serialized.");
          if (!['png','jpg','jpeg','webp'].includes(extension) || image.mimeType !== outputMime) throw Error("This image format cannot be safely replaced by the crop editor.");
          const result = await saveDocumentRevision({path:context.linkedNotebookPath, sourcePath:context.linkedNotebookPath,
            content:image.base64, encoding:"base64", mimeType:image.mimeType}, revision);
          if (result.notSaved || result.reloaded) return;
          const savedPath = result.savedCopy || context.linkedNotebookPath;
          context.element.setAttribute("src", sourceFromNotebookPath(savedPath, owner.editorFilePath));
          context.element.setAttribute("data-nv-linked-path", savedPath);
        } catch (err) {
          if (!owner.wysiwyg.isConnected || !owner.wysiwyg.contains(context.element)) {
            alert(`Failed to overwrite linked image: ${err.message}`);
            return;
          }
          context.element.setAttribute("src", croppedDataUrl);
          context.element.removeAttribute("data-nv-linked-path");
          alert(`Could not overwrite the linked image; the cropped copy is retained in this document: ${err.message}`);
        }
      } else {
        context.element.setAttribute("src", croppedDataUrl);
        context.element.removeAttribute("data-nv-linked-path");
      }
    } else {
      context.element.setAttribute("src", croppedDataUrl);
      context.element.removeAttribute("data-nv-linked-path");
    }
    if (!owner.wysiwyg.isConnected || !owner.wysiwyg.contains(context.element)) return;
    const refreshed = buildImageContextFromElement(context.element, owner.editorFilePath);
    markHtmlEditorDirty(owner.wysiwyg, owner.editorFilePath);
    if (window.__nvActiveHtmlEditorContext?.editorElement !== owner.wysiwyg) return;
    updateSelectedImageState(refreshed);
    markSelectedImage(owner.wysiwyg, context.element);
    owner.imageToolsState.setSelectedImageForHandles(context.element);
  };
}

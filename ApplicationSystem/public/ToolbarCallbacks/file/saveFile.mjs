// Nodevision/ApplicationSystem/public/ToolbarCallbacks/file/saveFile.mjs
// This module dispatches save requests to the active native editor while preserving document ownership and editor priority. Shared helpers resolve editor context and SVG serialization, while this entry point coordinates save notifications and failure handling.

import {
  activeHtmlEditorContext, activePanelApi, finishInlineImageSave, htmlEditorPath,
  markdownEditorPath, readEditorSaveContext, refuseMismatchedEditorSave,
} from "./saveFile/EditorContext.mjs";
import { saveSvgEditor } from "./saveFile/SvgSave.mjs";
import { saveSourceDocument } from './saveFile/SaveSourceDocument.mjs';
import { saveFamilyBinary } from './saveFile/FamilyBinarySave.mjs';
import {
  notifyFileSaved,
  reportSaveFailure,
  resolveFilePath,
  sameSavePath,
  saveRasterCanvas,
  saveViaApi,
} from "./saveFile/utils.mjs";

// Dispatch saves in the established editor-priority order.
export default async function saveFile(options = {}) {
  const requestedPath =
    typeof options === "string" ? options : options?.path;
  const terrainMap = activePanelApi("[data-nv-map-editor]", "__nvMapApi")
    || (window.NodevisionState?.currentMode === "NVMAPediting" ? window.NVMapLayersContext?.api : null);
  if (terrainMap) {
    if (requestedPath && !sameSavePath(requestedPath, terrainMap.filePath)) return false;
    return terrainMap.save();
  }
  const gox = activePanelApi("[data-nv-gox]", "__nvGoxApi");
  if (gox) {
    if (typeof gox.save !== "function" || (requestedPath && !sameSavePath(requestedPath, gox.filePath))) return false;
    return gox.save();
  }
  const binary = activePanelApi('[data-nv-graphical-editor-root]', '__nvFamilyBinaryContext');
  if (binary) return saveFamilyBinary(binary, requestedPath, options);
  const owningHtmlContext = window.activeCell?.__nvHtmlEditorContext || document.activeElement?.closest?.('.panel-cell')?.__nvHtmlEditorContext || window.__nvActiveHtmlEditorContext;
  if (owningHtmlContext?.ownsRevisionSave && requestedPath && !sameSavePath(requestedPath, owningHtmlContext.filePath)) return false;
  const activeHtmlContext = activeHtmlEditorContext(requestedPath);
  const filePath = resolveFilePath(requestedPath || activeHtmlContext?.filePath);
  if (!filePath) { console.error("[saveFile] Cannot save: file path is missing."); return false; }

  const inActiveGameView =
    String(window.activePanel || "").toLowerCase() === "gameview"
    && typeof window.saveVirtualWorldFile === "function";
  if (inActiveGameView) {
    const saved = !!(await window.saveVirtualWorldFile(filePath));
    return saved ? notifyFileSaved(filePath) : false;
  }

  try {
    const mesh = activePanelApi('[data-nv-graphical-editor-root]', '__nvMeshEditorContext');
    if (mesh?.kind === 'glb') {
      if (!sameSavePath(filePath, mesh.filePath)) return false;
      if (!await mesh.save(filePath) || mesh.isDirty()) return false;
      return notifyFileSaved(filePath);
    }
    const wav = activePanelApi('[data-nv-wav-editor]', '__nvWavApi');
    if (wav?.isDirty()) return sameSavePath(filePath, wav.filePath) && await wav.save(filePath) ? notifyFileSaved(filePath) : false;
    const context = readEditorSaveContext(filePath, activeHtmlContext);
    const {
      mode, inGraphicalEditor, activePdfPath, activeGifPath, inMarkdownEditor,
      inWysiwygEditor, inMidiEditor, inKMLEditor, fileExt, canSaveRasterCanvas,
    } = context;
    await finishInlineImageSave();

    // Arduino views share a source owner; a retained Monaco instance for another
    // panel must not intercept their save.
    if (mode === 'IoTFirmwareEditing') {
      const arduino = activePanelApi('[data-nv-graphical-editor-root]', '__nvFamilyTextContext');
      if (!arduino || !sameSavePath(filePath, arduino.filePath)) return false;
      return await arduino.save(filePath) ? notifyFileSaved(filePath) : false;
    }

    // A revision-owning HTML session must save its own snapshot before generic serializers run.
    if (activeHtmlContext?.ownsRevisionSave) {
      if (fileExt === 'svg' || typeof activeHtmlContext.save !== 'function') return false;
      const result = await activeHtmlContext.save(filePath);
      if (!result || result.savedCopy || result.reloaded || result.notSaved || activeHtmlContext.isDirty) return false;
      return notifyFileSaved(filePath);
    }

    if (mode === "EPUBediting" && (activeHtmlContext?.save || typeof window.saveWYSIWYGFile === "function")) {
      const editorPath = activeHtmlContext?.filePath || htmlEditorPath();
      if (refuseMismatchedEditorSave("EPUB Editor", editorPath, filePath)) return false;
      const saved = activeHtmlContext?.save
        ? await activeHtmlContext.save(filePath)
        : await window.saveWYSIWYGFile(filePath);
      if (saved === false) return false;
      return notifyFileSaved(filePath);
    }

    // 1) Explicit editor state checks.
    if (mode === "GIFediting" && typeof window.GIFEditorContext?.save === "function") {
      const editorPath = activeGifPath || filePath;
      if (refuseMismatchedEditorSave("GIF Editor", editorPath, filePath)) return false;
      await window.GIFEditorContext.save(filePath);
      return notifyFileSaved(filePath);
    }
    if (canSaveRasterCanvas && (await saveRasterCanvas(filePath))) {
      return notifyFileSaved(filePath);
    }
    if (activePdfPath && sameSavePath(activePdfPath, filePath) && typeof window.currentSavePDFAnnotations === "function") {
      await window.currentSavePDFAnnotations(filePath);
      return notifyFileSaved(activePdfPath);
    }
    if (mode === "CodeEditing" && typeof window.saveCodeFile === "function") {
      const codeEditorPath = window.__nvCodeEditorActivePath || window.currentActiveFilePath;
      if (codeEditorPath && !sameSavePath(codeEditorPath, filePath)) {
        console.error("[saveFile] Refusing to save Code Editor buffer into a different path.", {
          editorPath: codeEditorPath,
          savePath: filePath,
        });
        return false;
      }
      if (await window.saveCodeFile(filePath) === false) return false;
      return notifyFileSaved(filePath);
    }
    if (!options?.graphicalEditor && window.monacoEditor && typeof window.monacoEditor.getValue === "function") {
      const monacoPath = window.__nvCodeEditorActivePath || window.currentActiveFilePath;
      if (monacoPath && !sameSavePath(monacoPath, filePath)) {
        console.error("[saveFile] Refusing to save Monaco buffer into a different path.", {
          editorPath: monacoPath,
          savePath: filePath,
        });
        return false;
      }
      const editor = window.monacoEditor;
      const content = editor.getValue();
      const unchanged = await saveSourceDocument(editor, {
        path: filePath,
        sourcePath: monacoPath || filePath,
        content,
        encoding: window.currentFileEncoding || "utf8",
        bom: Boolean(window.currentFileBom),
      });
      if (!unchanged || window.monacoEditor !== editor) return false;
      return notifyFileSaved(filePath, editor);
    }
    if (mode === "CSVediting" && window.__nvCsvEditor) {
      const editor = window.__nvCsvEditor;
      if (refuseMismatchedEditorSave("CSV Editor", editor.filePath, filePath)) return false;
      if (typeof window.saveWYSIWYGFile !== 'function') throw Error('CSV revision-aware save is unavailable; reopen the document.');
      if (await window.saveWYSIWYGFile(filePath) === false) return false;
      return notifyFileSaved(filePath);
    }
    if (typeof window.getEditorMarkdown === "function" && (!options?.graphicalEditor || mode === "MDediting" || sameSavePath(markdownEditorPath(), filePath))) {
      const editorPath = markdownEditorPath();
      if (refuseMismatchedEditorSave("Markdown Editor", editorPath, filePath)) return false;
      if (typeof window.saveMDFile !== 'function') throw Error('Markdown revision-aware save is unavailable; reopen the document.');
      if (await window.saveMDFile(filePath) === false) return false;
      return notifyFileSaved(filePath);
    }
    if (context.inSvgEditor) return await saveSvgEditor(context);
    if (inWysiwygEditor && (activeHtmlContext?.getHTML || typeof window.getEditorHTML === "function")) {
      const editorPath = activeHtmlContext?.filePath || htmlEditorPath();
      if (refuseMismatchedEditorSave("HTML/WYSIWYG Editor", editorPath, filePath)) return false;
      if (fileExt === "svg") {
        console.error("[saveFile] Refusing to save HTML/WYSIWYG content into an SVG path.", {
          editorPath,
          savePath: filePath,
        });
        return false;
      }
      const getHTML = activeHtmlContext?.getHTML || window.getEditorHTML;
      const content = getHTML();
      await saveViaApi({
        path: filePath,
        sourcePath: editorPath || filePath,
        content,
        editorKind: activeHtmlContext?.saveKind || "html-wysiwyg",
      });
      return notifyFileSaved(filePath);
    }

    // 2) Editor-specific save hooks (guarded by mode/context).
    if (inMidiEditor && typeof window.saveMIDIFile === "function") {
      const saved = await window.saveMIDIFile(filePath, { notify: false });
      if (saved === false) return false;
      return notifyFileSaved(filePath);
    }
    if (inKMLEditor && typeof window.currentSaveKML === "function") {
      await window.currentSaveKML(filePath);
      return notifyFileSaved(filePath);
    }
    if ((inMarkdownEditor || inGraphicalEditor) && typeof window.saveMDFile === "function") {
      const editorPath = markdownEditorPath();
      if (refuseMismatchedEditorSave("Markdown Editor", editorPath, filePath)) return false;
      if (await window.saveMDFile(filePath) === false) return false;
      return notifyFileSaved(filePath);
    }
    if ((inWysiwygEditor || inGraphicalEditor) && (activeHtmlContext?.save || typeof window.saveWYSIWYGFile === "function")) {
      const editorPath = activeHtmlContext?.filePath || htmlEditorPath();
      if (refuseMismatchedEditorSave("HTML/WYSIWYG Editor", editorPath, filePath)) return false;
      if (fileExt === "svg") {
        console.error("[saveFile] Refusing to save HTML/WYSIWYG content into an SVG path.", {
          editorPath,
          savePath: filePath,
        });
        return false;
      }
      const saved = activeHtmlContext?.save
        ? await activeHtmlContext.save(filePath)
        : await window.saveWYSIWYGFile(filePath);
      if (saved === false) return false;
      return notifyFileSaved(filePath);
    }

    // 3) Generic text fallback for simple editors.
    const markdownEl = document.getElementById("markdown-editor");
    if (markdownEl && "value" in markdownEl) {
      await saveViaApi({ path: filePath, sourcePath: filePath, content: markdownEl.value });
      return notifyFileSaved(filePath);
    }

    console.error("[saveFile] Cannot save: editor state not recognized.");
    return false;
  } catch (err) {
    console.error(`[saveFile] Failed to save "${filePath}":`, err);
    if (options?.throwOnError) throw err;
    reportSaveFailure(filePath, err);
    return false;
  }
}

// Preserve the global entry points used by existing toolbars and hotkeys.
if (typeof window !== "undefined") {
  window.saveFile = saveFile;
  window.saveCurrentFile = saveFile;
}

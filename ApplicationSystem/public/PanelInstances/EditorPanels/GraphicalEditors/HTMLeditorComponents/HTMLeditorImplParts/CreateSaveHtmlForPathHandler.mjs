// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HTMLeditorImplParts/CreateSaveHtmlForPathHandler.mjs
// This module implements create Save Html For Path Handler behavior for the HTMLeditorImpl feature. Its dependencies and instance state are supplied explicitly so other editor instances remain independent.

import { resolveEditorHookSavePath, isSvgEditorSavePath } from "./IsSvgEditorSavePath.mjs";
import { updateToolbarState } from "../../../../../panels/createToolbar.mjs";
import { activateHtmlPropertiesContext, removeHtmlPropertiesContext } from "/PanelInstances/Common/HtmlProperties/HtmlPropertiesContexts.mjs";
import { installPublishedMidi, verifyPublishedMidi } from '/ToolbarJSONfiles/installPublishedMidi.mjs';
import { documentRevision, saveDocumentRevision, sameDocumentPath } from '/utils/documentRevision.mjs';
import { htmlEditorOwnerIsActive } from './HtmlEditorOwnerIsActive.mjs';

// Create Save Html For Path Handler operations.
export function createSaveHtmlForPathHandler(owner) {
  return async path => {
    const targetPath = resolveEditorHookSavePath("HTML/WYSIWYG Editor", owner.filePath, path);
    if (isSvgEditorSavePath(targetPath)) {
      throw new Error("HTML/WYSIWYG Editor cannot save HTML content into SVG files.");
    }
    if (owner.htmlSession.wysiwyg.querySelector('[data-nv-midi-score]') && ![...owner.htmlSession.hidden.children].some(record => record.dataset.script?.includes('nodevision-published-midi'))) {
      const runtime = await installPublishedMidi(owner.filePath);
      const record = document.createElement('div'); record.dataset.scriptKey = 'nodevision-published-midi';
      record.dataset.script = `/* nodevision-published-midi */ import(${JSON.stringify('./' + runtime)});`;
      owner.htmlSession.hidden.appendChild(record);
    }
    if (owner.htmlSession.wysiwyg.querySelector('[data-nv-midi-score]')) {
      await verifyPublishedMidi([...owner.htmlSession.hidden.children], owner.filePath);
    }
    const content = owner.htmlSession.getHtmlForSave();
    const savedRevision = owner.htmlSession.htmlEditorContext.revision;
    const nextDiskRevision = await documentRevision(new TextEncoder().encode(content));
    if (!htmlEditorOwnerIsActive(owner.htmlSession)) return false;
    const saveResult = await saveDocumentRevision({
        path: targetPath,
        sourcePath: owner.filePath,
        content,
        editorKind: "html-wysiwyg"
      }, sameDocumentPath(targetPath, owner.filePath) ? owner.htmlSession.diskRevision : null, { onReload: async () => {} });
    if (saveResult.reloaded) return { reloaded: true };
    if (saveResult.savedCopy) return false;
    if (sameDocumentPath(targetPath, owner.filePath)) owner.htmlSession.diskRevision = nextDiskRevision;
    if (owner.htmlSession.htmlEditorDisposed || savedRevision !== owner.htmlSession.htmlEditorContext.revision) return;
    owner.htmlSession.wysiwyg.__nvHtmlDirty = false;
    if (window.__nvActiveHtmlEditorContext === owner.htmlSession.htmlEditorContext) {
      window.NodevisionState.fileIsDirty = false;
      updateToolbarState({
        fileIsDirty: false
      });
    }
    console.log("Saved WYSIWYG file:", targetPath);
    return true;
  };
}

export function createActivateHtmlEditorContextHandler(owner) {
  return () => {
    if (owner.htmlSession.htmlEditorDisposed || !owner.htmlSession.isCurrentRender() || !owner.container.isConnected || !owner.htmlSession.wysiwyg.isConnected) return false;
    if (window.__nvActiveHtmlEditorContext !== owner.htmlSession.htmlEditorContext) window.__nvActiveHtmlEditorContext?.editorElement?.__nvProgrammaticHistory?.flush?.();
    const displayPath = owner.htmlSession.embeddedOwner?.filePath || owner.filePath;
    const alreadyActive = window.__nvActiveHtmlEditorContext === owner.htmlSession.htmlEditorContext && window.NodevisionState?.currentMode === owner.htmlSession.editorMode;
    window.NodevisionState = window.NodevisionState || {};
    window.NodevisionState.fileIsDirty = Boolean(owner.htmlSession.wysiwyg.__nvHtmlDirty);
    window.NodevisionState.currentMode = owner.htmlSession.editorMode;
    window.NodevisionState.selectedFile = displayPath;
    window.NodevisionState.activeEditorFilePath = displayPath;
    window.currentActiveFilePath = displayPath;
    window.filePath = displayPath;
    window.selectedFilePath = displayPath;
    window.__nvWysiwygActivePath = displayPath;
    window.__nvHtmlEditorActivePath = displayPath;
    window.__nvActiveHtmlEditorContext = owner.htmlSession.htmlEditorContext;
    const owningCell = owner.container.closest?.(".panel-cell");
    if (owningCell) owningCell.__nvHtmlEditorContext = owner.htmlSession.htmlEditorContext;
    window.__nvTableEditorRoot = owner.htmlSession.wysiwyg;
    window.HTMLWysiwygTools = owner.htmlSession.ownedTools;
    window.HTMLLayersContext = owner.htmlSession.layersContext;
    window.NodevisionMetadataTools = owner.htmlSession.metadataTools;
    if (owner.htmlSession.setEditorHtmlForPath) window.setEditorHTML = owner.htmlSession.setEditorHtmlForPath;
    window.getEditorHTML = owner.htmlSession.getHtmlForSave;
    window.saveWYSIWYGFile = owner.htmlSession.saveHtmlForPath;
    activateHtmlPropertiesContext(owner.htmlSession.htmlEditorContext);
    owner.htmlSession.embeddedOwner?.onActivate?.();
    if (!alreadyActive) updateToolbarState({
      currentMode: owner.htmlSession.editorMode,
      selectedFile: displayPath,
      activeEditorFilePath: displayPath
    });
    return true;
  };
}

export function createCleanupHTMLActiveContextHandler(owner) {
  return () => {
    owner.htmlSession.htmlEditorDisposed = true;
    removeHtmlPropertiesContext(owner.htmlSession.htmlEditorContext);
    owner.htmlSession.transactions.dispose();
    owner.htmlSession.sourceDocument.dispose();
    owner.htmlSession.selection.dispose();
    if (window.HTMLLayersContext === owner.htmlSession.layersContext) window.HTMLLayersContext = null;
    owner.htmlSession.wysiwyg.__nvHtmlTransactions = null;
    owner.htmlSession.wysiwyg.__nvHtmlSelection = null;
    owner.htmlSession.wysiwyg.__nvHtmlEditorContext = null;
    owner.htmlSession.wrapper.removeEventListener("pointerdown", owner.htmlSession.activateHtmlEditorContext, true);
    owner.htmlSession.wrapper.removeEventListener("focusin", owner.htmlSession.activateHtmlEditorContext, true);
    const ownsGlobalHooks = window.__nvActiveHtmlEditorContext === owner.htmlSession.htmlEditorContext || window.getEditorHTML === owner.htmlSession.getHtmlForSave || window.saveWYSIWYGFile === owner.htmlSession.saveHtmlForPath || window.setEditorHTML === owner.htmlSession.setEditorHtmlForPath;
    if (owner.container.__nvHtmlEditorContext === owner.htmlSession.htmlEditorContext) owner.container.__nvHtmlEditorContext = null;
    if (owner.htmlSession.htmlEditorCell?.__nvHtmlEditorContext === owner.htmlSession.htmlEditorContext) owner.htmlSession.htmlEditorCell.__nvHtmlEditorContext = null;
    const currentCell = owner.container.closest?.(".panel-cell");
    if (currentCell?.__nvHtmlEditorContext === owner.htmlSession.htmlEditorContext) currentCell.__nvHtmlEditorContext = null;
    if (window.__nvActiveHtmlEditorContext === owner.htmlSession.htmlEditorContext) window.__nvActiveHtmlEditorContext = null;
    if (window.getEditorHTML === owner.htmlSession.getHtmlForSave) window.getEditorHTML = undefined;
    if (window.saveWYSIWYGFile === owner.htmlSession.saveHtmlForPath) window.saveWYSIWYGFile = undefined;
    if (window.setEditorHTML === owner.htmlSession.setEditorHtmlForPath) window.setEditorHTML = undefined;
    if (ownsGlobalHooks && window.__nvWysiwygActivePath === owner.filePath) window.__nvWysiwygActivePath = null;
    if (ownsGlobalHooks && window.__nvHtmlEditorActivePath === owner.filePath) window.__nvHtmlEditorActivePath = null;
    if (window.NodevisionMetadataTools?.owner === owner.htmlSession.wysiwyg) window.NodevisionMetadataTools = null;
    try {
      if (window.HTMLWysiwygTools?.getEditorElement?.() === owner.htmlSession.wysiwyg) window.HTMLWysiwygTools = {};
    } catch {
      window.HTMLWysiwygTools = {};
    }
  };
}

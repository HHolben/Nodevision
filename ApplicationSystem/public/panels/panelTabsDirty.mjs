// Nodevision/ApplicationSystem/public/panels/panelTabsDirty.mjs
// This module checks tab-owned editor sessions before a panel tab can be closed.

export function tabLooksDirty(tab, state = null) {
  if (tab.contentElement?.querySelector?.('[data-nv-wav-editor]')?.__nvWavApi?.isDirty()) return true;
  if(tab.contentElement?.querySelector?.("[data-nv-map-editor]")?.__nvMapApi?.isDirty())return true;
  if (tab.contentElement?.querySelector?.("[data-nv-gox]")?.__nvGoxApi?.isDirty()) return true;
  if (tab.contentElement?.querySelector?.('[data-nv-graphical-editor-root]')?.__nvMidiEditorContext?.isDirty?.()) return true;
  const family = tab.contentElement?.querySelector?.('[data-nv-graphical-editor-root]')?.__nvFamilyTextContext;
  if (family?.isSaving?.()) return true;
  if (family?.ownerCount && family.ownerCount() > 1) return false;
  if (family?.isDirty?.()) return true;
  if (tab.contentElement?.querySelector?.('[data-nv-graphical-editor-root]')?.__nvFamilyBinaryContext?.isDirty?.()) return true;
  const isEditor = /editor/i.test(tab.panelType || "") || /editor/i.test(tab.panelClass || "");
  if (!isEditor) return false;
  const session = tab.contentElement?.__nvCodeEditorSession;
  if (session?.dirty) return true;
  const svgContext = tab.contentElement?.__nvSvgEditorContext;
  if (svgContext?.isDirty?.() || svgContext?.dirty) return true;
  const htmlContext = tab.contentElement?.__nvHtmlEditorContext ||
    tab.contentElement?.querySelector?.('[data-nv-graphical-editor-root], #graphical-editor')?.__nvHtmlEditorContext;
  if (typeof htmlContext?.isDirty === 'function' ? htmlContext.isDirty() : htmlContext?.isDirty) return true;
  const active = !state || tab.tabId === state.activeTabId;
  return active && Boolean(window.__nvCodeEditorDirty || window.NodevisionState?.fileIsDirty);
}

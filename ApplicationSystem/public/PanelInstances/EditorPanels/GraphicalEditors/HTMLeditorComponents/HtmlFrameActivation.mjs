// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameActivation.mjs
// This module activates the owning isolated HTML session and refreshes the shared toolbar when its context changes.
import { updateToolbarState } from '/panels/createToolbar.mjs';
import { activateHtmlPropertiesContext } from '/PanelInstances/Common/HtmlProperties/HtmlPropertiesContexts.mjs';

export function activateHtmlFrameContext({ context, container, path, selection, layers, publishLayers, disposed }) {
  if (disposed || (window.__nvPanelTabContentIsActive && !window.__nvPanelTabContentIsActive(container))) return false;
  const changed = window.__nvActiveHtmlEditorContext !== context || window.NodevisionState?.currentMode !== 'HTMLediting';
  window.__nvActiveHtmlEditorContext = context;
  if (layers) publishLayers(layers);
  if (selection) activateHtmlPropertiesContext(context);
  window.NodevisionState = window.NodevisionState || {};
  Object.assign(window.NodevisionState, { currentMode: 'HTMLediting', selectedFile: path, activeEditorFilePath: path, fileIsDirty: context.isDirty });
  if (changed) updateToolbarState({ currentMode: 'HTMLediting', selectedFile: path, activeEditorFilePath: path, fileIsDirty: context.isDirty }, { rebuildDropdowns: false });
  return true;
}

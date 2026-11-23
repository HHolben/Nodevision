// Nodevision/ApplicationSystem/public/ToolbarCallbacks/edit/editWorldMap.mjs
// This module opens the current world's existing map editor after verifying the active editing mode and authoring permissions, and reports failures through the status bar.
import { worldAuthoringAllowed } from '/MetaWorld/WorldAuthoringPermissions.mjs';
import { setStatus } from '/StatusBar.mjs';

export default async function editWorldMap() {
  try {
    const ctx = window.VRWorldContext;
    if (!['Virtual World Editing', 'VR World Editing'].includes(window.NodevisionState?.currentMode) || !ctx || !worldAuthoringAllowed(ctx.movementState) || ctx.movementState?.playerMode !== 'creative' || ctx.currentWorldDefinition?.metadata?.creature) {
      throw new Error('Open an editable world in Virtual World Editing mode to use the world map.');
    }
    const worldPath = ctx.state?.currentWorldPath;
    const { openWorldMap } = await import('/MetaWorld/WorldMap/Panel.mjs');
    // The active world may have changed while the module was loading.
    if (window.VRWorldContext !== ctx || ctx.state?.currentWorldPath !== worldPath || ctx.currentWorldDefinition?.metadata?.creature || !['Virtual World Editing', 'VR World Editing'].includes(window.NodevisionState?.currentMode) || !worldAuthoringAllowed(ctx.movementState) || ctx.movementState?.playerMode !== 'creative') throw new Error('The active world changed. Select the world and try again.');
    const panel = openWorldMap(ctx);
    if (!panel) throw new Error('The world map is unavailable for this world.');
    return panel;
  } catch (error) {
    console.warn('World Map Editor:', error);
    setStatus('World Map Editor', error?.message || 'Unable to open the world map.');
    return false;
  }
}

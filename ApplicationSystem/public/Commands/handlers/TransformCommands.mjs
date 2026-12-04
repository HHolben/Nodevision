// Nodevision/ApplicationSystem/public/Commands/handlers/TransformCommands.mjs
// Sends shared transform commands to the currently active raster selection context.
import { getActiveRasterSelection } from '../../PanelInstances/EditorPanels/GraphicalEditors/PNGeditorComponents/RasterSelectionContext.mjs';
export function transformCommand(args, context) {
  const name=context.commandId.split('.').at(-1);
  const editor=getActiveRasterSelection();
  return editor?.action(name) || false;
}

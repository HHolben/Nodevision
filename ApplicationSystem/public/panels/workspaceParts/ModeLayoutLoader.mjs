// Nodevision/ApplicationSystem/public/panels/workspaceParts/ModeLayoutLoader.mjs
// This module loads validated user layout data or registered application-owned mode defaults.

import { readUserModeLayout } from './ModeLayoutData.mjs';

const applicationLayouts = new Set([
  '/Layouts/ModeLayouts/DefualtSVGEditorMode.mjs', '/Layouts/ModeLayouts/MidEditorMode.mjs',
  '/Layouts/ModeLayouts/ScadEditorMode.mjs', '/Layouts/ModeLayouts/GifEditorMode.mjs',
  '/Layouts/ModeLayouts/KMLviewerMode.mjs', '/Layouts/ModeLayouts/KMLeditorMode.mjs',
  '/Layouts/ModeLayouts/HandwritingOcrMode.mjs'
]);

export async function importModeLayout({ userModulePath, defaultModulePath, fallbackModulePaths = [] }) {
  if (!applicationLayouts.has(defaultModulePath)) throw new Error('Unregistered application mode layout');
  for (const candidate of [userModulePath, ...fallbackModulePaths].filter(Boolean)) {
    try {
      const layout = await readUserModeLayout(candidate);
      if (layout) return layout;
    } catch (err) {
      console.warn(`User mode layout unavailable; using another layout: ${candidate}`, err);
    }
  }
  const mod = await import(defaultModulePath);
  return mod.default || mod.layout || mod.SVG_EDITOR_MODE_LAYOUT || mod.MID_EDITOR_MODE_LAYOUT || mod.HANDWRITING_OCR_MODE_LAYOUT || mod.GIF_EDITOR_MODE_LAYOUT || null;
}


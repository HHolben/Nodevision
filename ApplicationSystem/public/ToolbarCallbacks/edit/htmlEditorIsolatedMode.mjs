// Nodevision/ApplicationSystem/public/ToolbarCallbacks/edit/htmlEditorIsolatedMode.mjs
// This callback selects the isolated HTML editing surface for the active document.
import { setHtmlEditorSurface } from './htmlEditorSurface.mjs';
export default function htmlEditorIsolatedMode() { return setHtmlEditorSurface('isolated-basic'); }

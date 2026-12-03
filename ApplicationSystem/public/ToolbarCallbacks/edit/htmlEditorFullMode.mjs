// Nodevision/ApplicationSystem/public/ToolbarCallbacks/edit/htmlEditorFullMode.mjs
// This callback selects the full HTML editing surface for the active document.
import { setHtmlEditorSurface } from './htmlEditorSurface.mjs';
export default function htmlEditorFullMode() { return setHtmlEditorSurface('full'); }

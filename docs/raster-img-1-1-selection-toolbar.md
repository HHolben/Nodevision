# Raster selection rendering and Transform toolbar

## Completion checklist

- [x] Replace the magnified native-resolution selection canvas with a separate SVG path using non-scaling screen-width strokes; preserve the pixel mask and image serialization.
- [x] Render rectangle, ellipse/circle and lasso gestures and completed mask boundaries; keep transformation box, pivot and handles in display coordinates.
- [x] Move selection, transform, clipboard and configuration controls into the shared Draw → Transform sub-toolbar, with JPEG-only background configuration.
- [x] Route commands through the active panel's registered raster selection context; update active tool, mode, action availability and lifecycle cleanup.
- [x] Exercise production PNG/JPEG editing, undo/redo, saving/reopening, toolbar switching, active/inactive documents and close cleanup.
- [x] Exercise a 32×32 fixture at 25%, 100%, 200%, 500%, 1,000%, 2,000% and 137% with live gesture geometry, stroke and handle checks; cover viewport resizing and scrolling.
- [x] Run focused raster, save and toolbar regression tests and development audits; retain the inherited large-module finding below.

The original overlay painted a one-image-pixel boundary into a native-resolution canvas and scaled that canvas with the image. Its drag outline also had a one-native-pixel minimum, so its effective screen width grew at magnification and interpolation blurred it. The replacement SVG retains native image coordinates and uses a 1.5 CSS-pixel non-scaling stroke. The completed selection path follows the binary mask's boundary; the drag path is independent of the image and never enters the saved canvas. Transformation handles remain fixed-size display elements. Replacing the box border with an outline also removes a one-pixel handle alignment error.

`node scripts/test-raster-img1-browser.mjs` ran the authenticated application with a disposable Notebook and sandboxed Chromium; 109 script-dispatched production checks passed at device-pixel ratio 1 and 108 at ratio 2, including the zoom matrix, mask operations, pan/resize, PNG/JPEG save/reopen, toolbar switching and two simultaneous raster editors and interruption of an in-progress transform when the active panel changes. The focused raster, analysis, save and toolbar suite passed 11 test files. The captured 1,000% in-progress rectangle at device-pixel ratio 1 was also visually inspected: the dashed outline remains narrow and aligned with the pixel-art fixture. Other display configurations and subjective human acceptance were not exhaustively inspected.

The dirty-source audit reports the pre-existing 1,778-code-line `PNGeditor.mjs` (1,778 at HEAD); the integration changes one existing call without increasing its code-line count. The new raster modules pass the mechanical checks. The non-JavaScript audit entries require manual review; JSON syntax and the Landlock policy change were reviewed separately. The application-wide large-module inventory reports inherited findings and is not a clean standards certification.

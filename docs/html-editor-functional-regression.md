# HTML editor functional regression

## Working checklist

- [x] Trace production initialization, surface choice, document loading and canvas layout.
- [x] Remove the development selector from the canvas and place mode commands in Edit.
- [x] Restore full-height editing for short and empty documents.
- [x] Verify both modes, editing, history, switching, saving, reopening and live preview in the production browser.
- [x] Exercise initialization failure, blank and multiple documents, panel replacement, frame replacement and a MIDI widget in the production browser.
- [x] Run focused HTML, save, projection, resource and toolbar regressions and standards audits; see limitations below.
- [x] Reconcile compatibility limits and trust-boundary documentation with actual evidence.

The default graphical HTML editor inserts the development-mode notice before its document canvas; it does not automatically select isolated mode. A disposable authenticated Chromium reproduction rendered text, nested formatting, styles and a relative image, so it does not establish why the user's particular document appeared blank. It did expose a separate layout defect: the absolute zoom layer shrank the editable root to its content height (216 pixels in a 682-pixel viewport), leaving most of a short page outside the editable surface. The current change makes the root fill the viewport and retains a small active-mode label. The original document is not modified or inspected by the test.

The full editor remains the default and still uses the application document. Its legacy trust boundary is not safe for untrusted HTML. Isolated mode retains parse5 canonical ownership, controlled projection and its existing restricted frame; it remains limited and does not yet replace the full editor. Privileged DMS authority remains disabled.

The authenticated production Chromium workflow rendered styled text, a relative image and a MIDI score in the full editor; verified dirty and pending-save mode guards; edited and saved in both modes; exercised isolated undo/redo, live preview, and frame replacement; and verified preserved image references, embedded object source and MIDI metadata after reopening. The isolated projection labels the MIDI score as inactive instead of displaying an empty element. Its script-disabled frame and limited CSS/media/widget support remain unchanged.

The failure-injection browser check returned HTTP 503 when opening isolated mode, verified an explicit recovery message and reopened the saved document. The isolated initialization now propagates startup failure to its mode controller instead of leaving a partially initialized context. A new empty HTML file was created through the application API, edited and saved in full mode, opened in isolated mode, and reopened; blank and second documents also opened independently, and reopening the first retained its saved content. Two concurrently mounted HTML tabs retained independent contexts while switching both to isolated mode. The 37-file HTML suite, 12 media/publication/viewer/security test files and focused raster/save/toolbar suite passed; the production MIDI composition/save check also passed. The dirty audit flags the inherited oversized `PNGeditor.mjs` (1,778 code lines both before and after this change); non-JavaScript changes require manual review. This is not comprehensive media, hostile-document, physical-print, or subjective visual acceptance.

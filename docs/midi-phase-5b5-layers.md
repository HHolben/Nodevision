# Phase 5B.5 — MIDI track management in Layers

The existing Layers panel accepts an editor-owned MIDI provider. **View → View Layers** opens that panel in the File Manager cell of the default MIDI layout, keeping the score visible. The provider uses the shared layer-row controls and displays tracks in file order with their names and channel-specific instrument selectors. Multichannel tracks expose one selector per channel, shared channels require the mixer's existing confirmation, and General MIDI channel 10 remains restricted to percussion. Other imported programs remain visible as unsupported sound assignments.

The MIDI editor and mixer share the canonical document, active track, instrument history and per-document mixer state. Selecting a track from either panel updates the other and changes the displayed score without reparsing. Selection and insertion cursor snapshots are kept by track object and updated when positions change. Mixer sliders do not reconstruct Layers. Structural changes rebuild the track rows, not the MIDI document or unrelated score tracks. Opening Layers uses a second existing workspace cell; a custom MIDI layout without another cell reports that requirement rather than replacing the score.

## Track transactions

`MidiTrackTransactions.mjs` prepares reversible changes to the original track, chunk and event objects. Deletion removes the complete track and its paired notes from the relevant indexes; undo restores the same objects, original position, events and indexes. Other chunks retain their original serialized bytes. The final track cannot be deleted. Rename changes or inserts a track-name meta event using UTF-8 and supports empty names; unrelated metadata is preserved. Existing name bytes remain untouched until the user renames that track.

Adding a track creates a name, initial Acoustic Grand Piano program and end-of-track event. It selects the first unused melodic channel, excluding channel 10; if none is free, the user must explicitly choose a shared channel or cancel. An added track uses that channel when inserting notes. Adding a second track to format 0 converts its header to format 1; undo restores the original format. The serializer updates the canonical format and track-count header when structural edits are present, while completely untouched documents retain their original bytes.

All three operations are atomic MIDI history entries and mark the document dirty. Instrument assignment continues to use canonical program-change history, retains later changes and never automatically reassigns another track. Track deletion or addition stops playback and replaces its routing instance, preventing removed track indices or gain nodes from remaining active. Local mixer settings are keyed by track object and remain available if a deletion is undone; removed tracks are excluded from solo eligibility.

## Validation and performance

- The MIDI component tests cover add, rename, delete, undo/redo, stable track identity, note-index restoration, last-track protection, original bytes, other-track chunks, format-0 conversion, new-track note channel, and the exhausted-channel case.
- The disposable-workspace Chromium Layers test covers the View menu, score visibility, Delete-key focus, empty and populated track selection, channel-aware selectors, shared-channel cancellation and assignment, synchronization with the mixer, rename, add, note insertion, deletion confirmation and playback stop, undo/redo, complete-event restoration, independent MIDI documents, save/reopen and last-track protection. The shared HTML and SVG Layers component tests also passed.
- Existing MIDI browser, mixer, cursor, application, workspace and playback regression suites passed during integration. `git diff --check` passed.
- On one small three-track Chromium fixture, a rename took approximately 157 ms and adding a track took approximately 149 ms, including synchronous panel updates and headless browser scheduling. The rename test observed no MIDI parse, score layout or score mount. These single samples are not a baseline comparison or performance guarantee.

## Files and limitations

New modules include `MidiTrackTransactions.mjs`, `MidiTrackManager.mjs`, `MidiLayersContext.mjs` and `collectLayerProviders.mjs`; the MIDI document, history, mixer, editor, shared Layers panel and View toolbar were updated to integrate them. New component and browser tests are in `MidiTrackTransactions.test.mjs`, `MidiTrackManager.test.mjs`, `scripts/test-midi-layers.mjs` and `scripts/midi-layers-browser.mjs`.

The Layers list is not virtualized for files with very many tracks. Track names written by this editor use UTF-8; MIDI files do not specify a universal text encoding. The previously oversized MIDI editor and toolbar modules still exceed the project line limit; newly added modules and the modified Layers panel are below it. Percussion synthesis and other pre-existing playback limitations remain as documented in `midi-phase-5b3-playback.md`.

# Phase 5B.2 — implementation in progress

The instrument mixer is not yet integrated into the editor. The present changes are foundations, not a working multitrack mixer or playback system.

## Implemented foundations

`MidiInstruments.mjs` defines the five requested General MIDI programs, their one-based display numbers, families, ranges, and proposed audio-provider identifiers. No samples or new instrument sounds have been added. `MidiPrograms.mjs` exposes track channel information and shared-channel detection, and prepares initial program event edits while preserving later program events. It rejects General MIDI percussion channel 10. `MidiHistory.mjs` can record and replay those edits as canonical transactions. The caller must present shared-channel implications to the user before invoking an edit; the API does not do so itself.

`MidiMixerState.mjs` provides isolated in-memory volume, mute, and solo settings. It is not yet connected to any panel or audio output. Volume is local state and does not change CC7 or the saved MIDI document. The virtual keyboard's existing sine-wave preview was moved into a separate module without changing its behavior; it does not use the proposed instruments or mixer settings.

## Validation

The six MIDI component test files pass under `node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/*.test.mjs`. New tests cover registry numbers, program edit serialization and undo/redo, untouched other-track bytes, shared-channel detection, percussion rejection, and mixer state isolation and mute/solo precedence. `git diff --check` passes. Browser, audio, workspace, concurrency, and performance validation for this phase have not been performed.

## Outstanding work

The mixer panel, active-track selection, channel conflict presentation, editor integration, multitrack audio scheduler, tempo and program timing, instrument audition, playback lifecycle, and end-to-end tests remain to be implemented. The legacy editor still plays its simplified score preview. Mixer state is not yet retained by editor instances or persisted across a close/reopen. No performance measurements are available for this phase.

The file-length standard counts nonblank, noncomment code lines and requires fewer than 200 in native application files. The keyboard was split into modules and now has 170 such lines. The already-dirty `MIDIeditor.mjs` and `createToolbar.mjs` still have approximately 1,529 and 1,136 code lines respectively and require substantial behavior-preserving modularization. Other dirty application JavaScript files measured below 200 lines. JSON files are exempt.

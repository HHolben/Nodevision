# Phase 5B.2B — MIDI instrument mixer integration

The graphical MIDI editor provides **View → MIDI Instrument Mixer**. The editor-owned auxiliary panel can be hidden and reopened without replacing the workspace or losing its document's mixer settings. Each row shows the track number and name, its channels, channel-specific General MIDI instrument selectors, local volume, mute, and solo. The active track button updates the score using the existing canonical document and indexes; an empty track remains selected and displays an empty-track message. Track selections and cursor positions are retained when switching tracks.

## Program assignments and documents

The five selectors are populated from `MidiInstruments.mjs`; other imported program numbers are displayed as unsupported rather than changed. A program selection modifies the initial channel program using `MidiPrograms.mjs` and `MidiHistory.mjs`, with deterministic ordering inside its track. Later program events and unrelated events are preserved. Shared channels are labeled and require confirmation before editing. Because channel program state is shared across tracks, simultaneous initial programs in different tracks can conflict; the mixer does not reassign channels or claim to resolve ambiguous cross-track ordering. General MIDI channel 10 is labeled as percussion and its pitched-instrument selector is disabled.

Program edits are canonical MIDI transactions and participate in the document's dirty state, save, undo, and redo. Program-only history replay updates the mixer without rebuilding the score or changing the active track. Untouched files retain the canonical serializer's byte-identical behavior. Track mixer state is owned by each open editor instance, survives tab switches and hiding the panel, and is discarded on document close. It is not written into MIDI CC7 or workspace metadata.

## Local playback state and limitations

Volume values range from 0 to 127. Mute and multiple solos follow the mixer state's eligibility calculation, with mute taking precedence. `window.NodevisionMIDITools.mixer()` exposes per-track settings and calculated gain by zero-based track index, the current track index, and a subscription API for a future audio router. The existing monophonic playback and virtual keyboard preview do not consume this state or use distinct instrument sounds. The panel says so explicitly. No sampled or realistic instrument sounds are supplied by this phase.

The mixer is an editor-owned auxiliary region, not a separately dockable workspace tab. Initial program selectors do not edit later program changes. Track rows are built when the mixer is first opened; large numbers of tracks are not virtualized. Format 2 channels are treated as independent between tracks for shared-channel warnings. Channel 10 remains restricted even in files that use a different percussion convention.

## Validation

- The MIDI component/model and layout test files pass with `node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/*.test.mjs`.
- `scripts/test-midi-mixer.mjs` passes 31 real-workspace browser checks, including the View menu, track names and channel controls, percussion, shared-channel cancellation and confirmation, independent local controls, active empty and populated tracks, initial and inserted program undo/redo, two documents, hiding/reopening, save/close/reopen, and a 50,000-note document.
- The existing `test-midi-browser.mjs`, `test-midi-application.mjs`, `test-midi-workspace.mjs`, and `test-midi-cursor.mjs` suites pass in headless Chromium against disposable local servers.
- The mixer browser test checks that local control changes and opening a large mixer do not trigger score parsing, layout, or mounting. In one headless run, opening the three-track mixer through the toolbar took 147.6 ms and one slider event took 0.8 ms; opening the 50,000-note fixture's mixer took 288.7 ms and its slider event took 0.3 ms. These are individual wall-clock samples, not latency guarantees or a before/after benchmark.
- `git diff --check` passes.

## Modularity

The new mixer panel, row, track-description, and editor-helper modules each contain fewer than 200 nonblank, noncomment code lines. Extracting stateless helpers reduced the existing dirty `MIDIeditor.mjs` from approximately 1,529 to 1,501 code lines. The existing dirty `createToolbar.mjs` remains approximately 1,136 code lines. Both still exceed the project limit; this phase avoided the explicitly discouraged wholesale rewrite. JSON toolbar configuration is exempt from that limit.

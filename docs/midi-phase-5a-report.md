# Phase 5A — MIDI editing cursor and controls

## Result and architecture

Each MIDI editor instance owns a transient insertion boundary: track identity, neighboring canonical note IDs, exact tick, and channel. Ordered-index lookup resolves its current rank after edits. The cursor never creates a MIDI event, dirty revision, or history entry when it moves. Its green SVG line spans all five staff lines with a six-pixel overhang. Existing VexFlow staff coordinates and note hit metadata determine placement; navigation introduces no DOM geometry reads. Only the active editor with no selected notes displays it.

Empty staff clicks choose the nearest boundary. Left/Right navigate boundaries and use existing viewport scrolling across virtualized systems. One small SVG overlay is reused; cursor motion does not parse MIDI, rebuild indexes, format systems, reconstruct mounted score SVGs, or refresh the toolbar. Mounting after scrolling restores the overlay from logical state. Switching back to an existing tab restores that instance's cursor. Closing and loading a file as a new editor starts a fresh cursor; cursor state is not saved in MIDI files.

## Controls, timing, and history

- Delete removes selected canonical notes in one transaction, clears selection, and places the cursor at the earliest deleted tick. With no selection it does nothing.
- Backspace with no selection removes the canonical note immediately left of the cursor, then moves to the preceding boundary. Repeated Backspace is supported; no preceding note is a no-op.
- Both operations are non-ripple: surviving MIDI events retain their ticks. Existing grouped edits and incremental structural reflow remain in use. Undo/redo restore cursor and selection snapshots as well as canonical events and indexes.
- Physical commands require active MIDI score focus. Inputs, editable text, other panels, open modals, and modified deletion/navigation shortcuts are excluded. Virtual-keyboard Backspace/Delete buttons share the guarded command API; physical commands also work with that related keyboard focused. Modified keyboard keys do not insert pitches.
- Insert → Note → Whole Note / Half Note / Quarter Note / Eighth Note uses the document's actual PPQN. At PPQN 96 the durations are 384/192/96/48 ticks. Insertion preserves the chosen track, channel, velocity, and existing safety checks, with an explicit cursor tick rather than a display index. Empty-track insertion retains track/channel after the last note is deleted.
- SMPTE insertion and non-integral tick durations are rejected clearly. Overlapping or mixed-channel cursor boundaries are rejected rather than guessed. Existing same-pitch collision and end-of-track restrictions remain. Deletion does not collapse gaps.

The redundant editor toolbar is removed. Main Insert contains Note and Rest; Rest retains its explicit unsupported-timing explanation. Record Melody now lives in Run, backed by the existing capture implementation. File → Save File retains the existing save path. The virtual keyboard keeps its piano/octave controls and adds deletion buttons at the far right.

Nested Note menus exposed a shared toolbar construction-order bug: parent menus captured missing child dropdowns before they were cached. Dropdown resolution now occurs when interacting with the menu. MIDI deactivation also clears its mode when it still owns the action handler, preventing MIDI menus from remaining active over File Manager.

## Validation

All tests use disposable fixtures; `Notebook/test.html` is unchanged.

- `node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/*.test.mjs`: four test files pass, including five new cursor/model cases. Tests cover exact ticks, canonical identities, multi-track/channel preservation, other-track bytes, deletion, explicit insertion, history, and ambiguous/SMPTE rejection.
- `node scripts/test-midi-cursor.mjs`: 111 actual-application checks pass in repeated fresh Chromium sessions. Includes real toolbar menus and File save, empty staff, selection, physical/virtual deletion, non-ripple timing, history, PPQN 96/97, SMPTE, modal/text/panel focus isolation, tab lifecycle, Run recording, Rest explanation, playback, and 1,000/50,000-note virtualization.
- `node scripts/test-midi-workspace.mjs`: 80 checks pass after final lifecycle changes, including independent documents/history, grouped edits, background loading, save concurrency, dirty-tab guards, save/reopen, dense polyphony, other-track preservation, File Manager, recents, playback, and cleanup.
- `node scripts/test-midi-application.mjs`: 48 checks pass over 100/1,000/10,000/50,000-note fixtures.
- `node scripts/test-midi-browser.mjs`: passes, preserving existing editing/rendering checks.
- Toolbar JSON/save-file unit suites pass. Syntax checks and `git diff --check` pass.

An additional broad sweep of panel/toolbar/save/preview tests under Node passed 22 of 27 files. Five unchanged tests failed outside the MIDI implementation: `panelTabsMove.test.mjs` lacks a MutationObserver mock; `workspaceAdjacentCell.test.mjs` incorrectly strips imports before evaluating source; `workspaceCollapse.test.mjs` imports browser code without a window mock; the two MIDI preview tests use `Deno.test` with no Deno runner installed. Mapping only `Deno.test` to `node:test` in a temporary test bootstrap makes both preview modules pass. No production shims or unrelated workspace changes were introduced for these test-environment failures. The three panel unit harness failures remain; the actual workspace browser suite passes.

## Performance evidence and limitations

See [machine-readable validation](midi-phase-5a-validation.json) for repeated cursor measurements. Each fresh session executes 1,000 alternating cursor moves on 1,000 and 50,000-note documents, checks unchanged serialized bytes, retains the original mounted score SVG nodes, and asserts zero parse/index/layout/format/mount/toolbar stages during the synchronous navigation loop. Both sizes retain five mounted systems and six SVG roots including the cursor.

The first final run overlapped other browser regressions and shows scheduler contention; use the subsequent isolated runs to assess cursor cost. No before/after FPS claim is made: cursor navigation is new functionality, these samples measure synchronous JavaScript handling, and headless Chromium timings vary. They exclude subsequent asynchronous scrolling, presentation, input-device latency, and hardware GPU performance. Existing score-editing paths still incur VexFlow work when a system must be re-engraved. Audible output and physical MIDI hardware require manual validation.

## Files changed

Production: `MIDIeditor.mjs`, new `MidiInsertionCursor.mjs`, `MidiDocument.mjs`, `MidiHistory.mjs`, `VirtualMidiKeyboard.mjs`, `insertToolbar.json`, `terminalToolbar.json`, and `panels/createToolbar.mjs` beneath `ApplicationSystem/public/`.

Tests: new `MidiInsertionCursor.test.mjs`, `scripts/test-midi-cursor.mjs`, and `scripts/midi-cursor-browser.mjs`; existing MIDI browser/application/workspace tests and paired/structural benchmark drivers now invoke duration commands rather than depend on the removed local select. Benchmark drivers retain a legacy-select adapter for comparison fixtures. Reports: this document and the adjacent validation JSON.

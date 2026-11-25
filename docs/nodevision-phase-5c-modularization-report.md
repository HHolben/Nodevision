# Nodevision Phase 5C — MIDI editor and toolbar modularization

## Executive summary

The two oversized entry modules were separated into focused collaborators while retaining their public entry points and instance ownership. `createToolbar.mjs` decreased from 971 to 191 nonblank, noncomment code lines; `MIDIeditor.mjs` decreased from 1,482 to 150. Each newly extracted application module is below 200 code lines. The current dirty application source files in the bounded audit also meet the limit.

The work preserves the previous viewer-return optimization: MIDI host deactivation updates the temporary Default context with `rebuildDropdowns: false`; the viewer browser regression asserts that no eager dropdown rebuild occurs. Headless timings below are input-dispatch measurements, not confirmation of physical display presentation or the previously reported 5–10 second delay.

## Architecture and ownership

The toolbar entry continues to export `createToolbar`, `updateToolbarState`, `hideToolbarSubToolbar`, and `showToolbarSubToolbar`. It owns the shared toolbar data and dropdown cache. Extracted modules divide item conditions (`toolbarItemState`), menu lifecycle (`toolbarDropdowns`), main item and identity preparation (`toolbarMainItems`), widgets (`toolbarWidgets`), panel context (`toolbarPanelContext`), button construction (`toolbarBuilders`), contextual controls (`toolbarSubToolbar`), feedback and resize observation (`toolbarFeedback`), event subscriptions (`toolbarEvents`), and action routing (`toolbarCommands`). The earlier `toolbarFileContext` and `toolbarPresentation` helpers remain in use. Dependencies are passed toward the builders; the lazy dropdown rebuild is a callback, avoiding a circular-import chain.

`MIDIeditor.mjs` continues to export `renderEditor` and maintains the active editor/cursor and host WeakMap at module scope. Each editor allocates its own `MidiEditorState` for the canonical document, history, track selections, notation caches, interaction, transport, loading generation and cleanup. Its composition root connects:

- `MidiEditorDocument`, `MidiEditorLoad`, and `MidiEditorSave` for canonical document initialization, cancellable loading and revision-aware saves.
- `MidiEditorSelection`, `MidiEditorCursor`, `MidiScorePointer`, `MidiEditorKeyboard`, and `MidiEditorCommands` for selection, cursor, pointer interaction, shortcuts, history and canonical edits.
- `MidiScoreController`, `MidiScoreSystems`, and `MidiScoreViewport` for notation, virtualized visible systems, incremental reflow and scroll anchoring.
- `MidiEditorTracks`, `MidiEditorPanels`, `MidiEditorTransport`, `MidiNotePreview`, `MidiMelodyCapture`, and `MidiToolbarActions` for Mixer/Layers, track selection, existing playback engine, preview and editor actions.
- `MidiEditorDom`, `MidiEditorHostContext`, and `MidiEditorRenderer` for mounting, workspace activation, stale-load guards and cleanup.

The existing document model, transactions, score layout, playback scheduler, instrument providers and sample library modules are reused. No intentional MIDI feature, toolbar label, command or file-format change was introduced. The change preserves two simultaneous MIDI editors by allocating state and controller closures per instance.

## Work and validation

The [progress log](nodevision-phase-5c-modularization-progress.md) records incremental extraction and timing checkpoints. An intermediate score-controller extraction incorrectly referenced the old pointer-handler variables; cursor, application and workspace browser checks exposed it. The references were corrected, the affected suites passed, and a focused score-controller test now verifies handler installation. Additional focused tests exercise independent editor state, selection, melody capture and note-preview resources.

The final focused Node command passed 24 test files covering the MIDI loader and components plus toolbar conditions, collapse, World Map unit behavior, and panel tab context/lifecycle. All static imports in 88 dirty application JavaScript modules resolved, syntax checks were run, and `git diff --check` passed. The broad Node panel suite had 11 passes and three harness failures: missing `MutationObserver` in `panelTabsMove.test.mjs`, a source-extraction `SyntaxError` in `workspaceAdjacentCell.test.mjs`, and missing `window` in `workspaceCollapse.test.mjs`. The tests and implicated workspace code are unchanged from HEAD; prior Phase 4I documentation also noted harness failures. These are not counted as passes.

The World Map browser suite passed repeatedly during baseline and toolbar checkpoints. Its first final-matrix attempt failed because the floating map close button was covered by the main toolbar. An isolated retry passed, as did multiple earlier checkpoints. Both outcomes are retained: the covered close button is an intermittent unverified workspace condition, not a clean first-pass result.

## Performance checkpoints

The fresh pre-refactor benchmark used a disposable authenticated application, headless Chromium, a 1200 × 900 window, synthetic 100- and 1,000-note fixtures and ten alternating viewer/editor tab clicks per size in one browser process. Viewer-return dispatch medians were 82.1 and 75.1 ms. The final toolbar checkpoint measured 59.1 and 70.3 ms. Several intermediate single-process checkpoints varied; after one slower 1,000-note observation of 141.5 ms, three independent processes after the track extraction measured medians of 65.5/83.2, 73.3/74.8 and 67.3/80.6 ms. Earlier repetitions also contained a 905 ms maximum; it is preserved in raw data. These observations do not prove statistical equivalence or presentation latency.

Raw records include [baseline](nodevision-phase-5c-baseline-performance.json), [toolbar checkpoint](nodevision-phase-5c-toolbar-final-performance.json), [score-controller correction](nodevision-phase-5c-score-fix-performance.json), and the [three track checkpoints](nodevision-phase-5c-tracks-performance-1.json); the progress log lists additional measurements. The previous [November 23 performance audit](midi-performance-audit-2026-11-23.md) contains the historical evidence and limitations.

## Final browser and lifecycle results

The final MIDI viewer, cursor, Mixer, Layers, playback, samples, browser, application and workspace browser suites passed after formatting. The separate 25-cycle workspace stress run without heap snapshots passed 107 assertions. Its explicit-collection heap was 70,295,554 bytes before the stress section, 71,448,850 after cycle one, and 71,592,745 after cycle 25. Large-score scroll probes mounted 100 and 104 note elements for the 10,000- and 50,000-note fixtures. [Stress data](nodevision-phase-5c-final-stress.json). This is a short observation, not proof of leak freedom.

A separate 25-cycle attempt with heap snapshots and listener counting timed out after its Chromium child exited and produced no snapshots. It cannot establish listener counts, detached-node retention or audio-node cleanup; the ordinary workspace suite and the no-snapshot stress run passed independently. The World Map suite failed once because its close button was covered, then passed on isolated retry; earlier checkpoints also passed.

A separate [editor activation benchmark](nodevision-phase-5c-final-activation.json) exercised text, HTML, image, File Manager, keyboard and retained MIDI tabs. Ten correlated MIDI tab-return samples per size reached the second animation-frame callback at medians of 60.9/61.8/61.0/60.6 ms for 100/1,000/10,000/50,000 notes. The benchmark asserted retained SVG identity and no MIDI refetch, reparse or score reconstruction on those returns. Animation-frame callbacks are presentation proxies, not proof of displayed pixels.

The [functional probe data](nodevision-phase-5c-final-functional.json) includes individual note-selection, cursor, Mixer, Layers and playback measurements. For example, 1,000 repeated synchronous cursor movements had a 0.4 ms median in both 1,000- and 50,000-note fixtures, with five mounted systems. These correlated handler timings do not establish end-to-end visual latency.

The final four-size viewer benchmark measured viewer-return dispatch medians of 60.3, 66.1, 77.0 and 85.8 ms for 100, 1,000, 10,000 and 50,000 notes, respectively. Editor-return medians were 44.1, 45.2, 54.4 and 56.8 ms. Single viewer opens were 857, 477, 481 and 636 ms; subsequent first editor opens were 546, 208, 268 and 546 ms. Each open is one observation and later sizes benefit from a warmed process. These figures are dispatch/operation timing, not physical display presentation. [Final raw benchmark](nodevision-phase-5c-final-performance.json).

## File-length audit

`scripts/audit-application-lines.mjs` uses Acorn tokens for JavaScript so multiline executable strings and templates are counted, while blank and comment-only lines are excluded. It scans native application source extensions under `ApplicationSystem` and excludes dependency/build directories and the third-party `public/lib` tree. JSON, YAML and CSV are exempt under the standard; assets and documentation are outside this source-module scan. One unrelated JavaScript file, `LinkViewer.mjs`, uses the utility's lexical fallback and should be reviewed if an exact count for that file is needed.

The [baseline audit](nodevision-phase-5c-line-baseline.json) examined 2,735 files: 2,475 compliant and 260 at or above the limit. The latest [final audit](nodevision-phase-5c-line-final.json) examined 2,822: 2,564 compliant and 258 at or above the limit. The final scan also includes two unchanged, compliant `.ino` and `.scad` files added to the auditor after the baseline; generated qmake and Qt files remain excluded. The only removed violations are the two target entry modules; no new violation was detected. No dirty application source in the scan is at or above the limit. The 258 remaining oversized files predate this phase and are listed in the raw final audit; they were not rewritten. The scan is a source-module inventory, not a complete audit of every programming standard or non-source asset.

## Remaining uncertainty

Headless synthetic tests do not establish physical display, real hardware MIDI or audio fidelity, real-world file interoperability, or leak freedom. Performance trials use correlated tab clicks and relatively few independent process runs. Browser traces and heap snapshots may include caches and unrelated application objects. An application packaging build was not run; validation used syntax, import-resolution, unit and real-application browser tests. Longer observation on the affected desktop and focused investigation of any reproducible slow or covered controls remain appropriate.

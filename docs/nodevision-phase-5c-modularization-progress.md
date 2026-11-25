# Phase 5C modularization progress

## Starting point

Branch `main`, HEAD `4c738ff`, with extensive pre-existing uncommitted MIDI, toolbar and report work. Preliminary nonblank/noncomment counts are 1,482 lines in `MIDIeditor.mjs` and 971 in `createToolbar.mjs`; precise reproducible counting is pending. Phase 4G–4J and the November 23 performance report establish the retained-editor/score virtualization, activation and deferred dropdown invariants. The latest measured post-fix viewer-return medians were 65–85 ms across synthetic sizes, not physical screen presentation.

## Responsibility and state map

The toolbar entry module currently combines global toolbar state, active-panel and user-preference listeners, item conditions and routing, dropdown lifecycle and caching, widget loading/cleanup, sub-toolbar construction and publication. `toolbarFileContext.mjs` and `toolbarPresentation.mjs` were already extracted. Dropdown caches and timers currently have shared toolbar lifetime; they must not be duplicated accidentally.

The MIDI entry module keeps `activeMidiInstance`, `activeMidiCursor` and a host WeakMap at module scope. Each `createMidiEditorInstance` owns its canonical document, history, selection and cursor, score virtualization caches, mixer/Layers/playback objects, listeners, loading generation and disposal. Helper modules already cover canonical document/index/history, score layout, insertion boundaries, mixer and Layers panels, playback, voices and instrument libraries. Shared active-host publication must remain separate from per-instance state.

## Checkpoints

Baseline unit, real-application browser, World Map toolbar and performance tests started before extraction. Results and each extraction checkpoint will be appended below.

### Baseline and first extraction

The exact initial count is 1,482 MIDI editor and 971 toolbar code lines. The audit utility scanned 2,735 native source files, reporting 2,475 compliant and 260 at or above 200; it explicitly excludes third-party `public/lib`, dependency/build directories, JSON/YAML/CSV, assets and documentation. One file required the lexical fallback; the full result is retained separately. The component/loader/panel unit tests passed (15 files); toolbar and World Map unit tests passed; all ten baseline browser suites including World Map and MIDI workspace passed with authorized loopback. The fresh full-workspace baseline's 100/1,000-note viewer-return medians were 82.1/75.1 ms over ten correlated clicks per size; no physical presentation claim follows.

Extracted `toolbarItemState.mjs` to own condition enrichment and button state application. A source-oriented CSV-condition test was updated to read the responsible module, retaining its assertion. Syntax, toolbar unit and World Map unit checks passed; the MIDI viewer browser suite passed. A fresh viewer-return checkpoint measured 61.6/91.6 ms medians for the same two sizes, with maxima 114.2/138.2 ms versus baseline maxima 115.2/151.5 ms. Single fresh process per checkpoint and correlated clicks do not establish statistical equivalence. Raw baseline and checkpoint records are saved alongside this log.

### Dropdown extraction

Moved pointer tracking, hover-safe-zone closing and viewport positioning to `toolbarDropdowns.mjs`. The original shared cache remains owned by the toolbar; it supplies a lazy rebuild callback rather than introducing a cyclic import. Syntax, toolbar unit, World Map browser and MIDI viewer browser checks passed. Ten correlated viewer-return clicks measured medians 82.8/95.4 ms for the two sizes, with maxima 147.0/146.4 ms; one process is insufficient to rule out small timing changes.

Correction: the first dropdown checkpoint's source-oriented toolbar test had failed because the test still read the old file; an earlier combined shell command masked its exit status. The assertion has now been moved to the extracted module, retaining checks for lazy invalidation, rebuilding, and reattachment. The corrected toolbar and World Map unit tests pass. The recorded browser and performance checks were unaffected.

### Main items and widgets

Extracted item ordering, identity and icon preparation into `toolbarMainItems.mjs`, and asynchronous widget loading plus cleanup into `toolbarWidgets.mjs`. World Map and MIDI viewer browser tests passed at each checkpoint; toolbar and World Map unit tests passed after updating their source references. Main-items viewer-return medians were 72.3/76.2 ms (max 94.9/251.1 ms); widget checkpoint medians were 73.9/75.3 ms (max 87.9/99.1 ms). The isolated 251 ms sample remains in raw records and cannot be attributed or dismissed from one run.

### Builder, sub-toolbar, and feedback checkpoints

Extracted shared button/dropdown construction to `toolbarBuilders.mjs`, sub-toolbar rendering to `toolbarSubToolbar.mjs`, and highlight sound, trace probes and toolbar-height observation to `toolbarFeedback.mjs`. The builder and sub-toolbar checkpoints each passed World Map, MIDI viewer, cursor and Mixer browser suites and toolbar/World Map unit tests; feedback passed World Map and viewer browser tests. Builder viewer-return medians/maxima were 68.1/90.2 and 73.5/92.7 ms; sub-toolbar 92.9/113.3 and 83.6/103.7 ms; feedback 62.2/98.5 and 91.0/179.8 ms. These are 100/1,000-note, ten correlated dispatches per size, not independent cold trials or display presentation.

### Toolbar integration checkpoint

Moved global listener registration to `toolbarEvents.mjs` and contextual command routing to `toolbarCommands.mjs`. The toolbar entry has 191 code lines after removing unused imports; every extracted toolbar module is below 200. Commands checkpoint World Map, viewer, cursor and Mixer browser tests and toolbar unit tests passed; viewer-return medians were 70.5/76.1 ms, maximum 123.7/101.6 ms. Relative imports resolve and the extracted files pass syntax checks. A complete post-cleanup browser checkpoint is running.

The broader Node panel test run reported 11 passes and three failures: `panelTabsMove.test.mjs` lacks `MutationObserver`; `workspaceAdjacentCell.test.mjs` has a source-extraction `SyntaxError`; `workspaceCollapse.test.mjs` lacks `window`. The test and implicated workspace files are unchanged from HEAD; previous Phase 4I reports already noted harness failures. These cannot be reported as passing or as newly established product regressions.

The final toolbar checkpoint passed World Map plus the viewer, cursor, Mixer, Layers, playback, samples, browser, application and workspace browser scripts. Its 100/1,000-note viewer-return dispatch medians were 59.1/70.3 ms (maxima 89.6/82.8 ms) against baseline 82.1/75.1 ms, with the same limitations on sample independence and presentation. The full Node panel test results remain 11 passed and three harness failures as described above.

## MIDI editor extraction

The first editor extraction moves melody-recording and preview ownership into a per-editor controller, retaining the original lazy UI and disposal behavior. Component tests and real-workspace checks are in progress before the next extraction.

Melody capture was extracted to `MidiMelodyCapture.mjs`, with recorder/preview state per editor. A focused two-controller isolation test and the component, viewer, workspace, cursor and playback suites passed. Viewer-return medians were 73.4/83.4 ms (max 164.3/120.8 ms). Save serialization and revision-aware completion moved to `MidiEditorSave.mjs`; component, viewer, application and workspace suites passed, including empty files and concurrent save behavior. Viewer-return medians were 69.5/92.5 ms (max 117.4/162.2 ms). These are correlated headless dispatch timings, not screen presentation.

Note-preview audio was extracted to `MidiNotePreview.mjs`, with its oscillator and gain owned per editor and the existing context cleanup preserved. A focused two-instance audio-resource test, component tests and viewer, cursor, playback and workspace browser suites passed. Viewer-return medians were 74.0/99.6 ms (maxima 111.7/123.9 ms).

Selection and range/cursor snapshots were extracted to `MidiEditorSelection.mjs`, with an isolation test covering two instances. Viewer, cursor, Mixer, Layers and workspace browser suites passed. Its one-process viewer-return timing medians were 121.0/113.3 ms, slower than earlier checkpoints; three further fresh-process timing runs are being collected before reaching a conclusion. The subsequent toolbar-action extraction is in its own validation checkpoint.

Three fresh processes after the selection/toolbar-action extraction measured viewer-return medians of 81.7/75.3, 72.2/73.9 and 81.5/73.0 ms, respectively. The third process had a 905.0 ms maximum for 100 notes and 196.9 ms for 1,000; raw results preserve both outliers. These runs do not reproduce the earlier slower medians as a consistent regression and do not establish equivalence.

Extracted MIDI toolbar routing to `MidiToolbarActions.mjs`; viewer, cursor, Mixer and Layers browser suites passed. Extracted score pointer selection, marquee and pitch dragging to `MidiScorePointer.mjs`, preserving per-instance state via accessors. Component, cursor, workspace, viewer and Mixer checks passed; viewer-return medians were 71.3/78.0 ms, maxima 125.2/102.5 ms. Keyboard/history replay extraction is undergoing its checkpoint.

Keyboard shortcuts and history replay moved to `MidiEditorKeyboard.mjs`; input-focus guards and per-instance handler ownership remain. Component, cursor, viewer, Layers and workspace tests passed. Viewer-return medians were 77.0/78.8 ms (max 131.8/88.7 ms). Note insertion, deletion, duration and clef commands are being extracted and tested against canonical document/history behavior.

Canonical note editing operations moved to `MidiEditorCommands.mjs`; MIDI component, cursor, viewer, Layers, application and workspace checks passed. Viewer-return medians were 64.7/71.2 ms (max 76.3/77.8 ms). Visible-system mounting and invalidation are being separated with the existing virtualization cache still owned per editor; the large-score browser checkpoint is in progress.

Visible-system mounting and row invalidation moved to `MidiScoreSystems.mjs`; virtualization state remains instance-owned. Component and cursor, viewer, Layers and workspace browser checks passed, including large scores. Viewer-return medians were 65.6/73.2 ms (max 75.9/117.9 ms). The insertion-cursor controller extraction is under validation.

The cursor controller moved to `MidiEditorCursor.mjs` while retaining canonical insertion boundaries and the shared active cursor overlay. Component, cursor, viewer, Layers and workspace tests passed; viewer-return medians were 64.9/75.2 ms (max 84.6/103.0 ms). Playback transport coordination is being checked separately; the scheduler itself is unchanged.

Transport coordination moved to `MidiEditorTransport.mjs` without changing the playback scheduler. Component, playback, cursor, Mixer, Layers, viewer and workspace tests passed; viewer-return medians were 70.0/70.0 ms (maxima 105.6/80.0 ms). Viewport anchoring and incremental reflow extraction is now in its browser checkpoint.

Viewport anchors, incremental score changes and scroll scheduling moved to `MidiScoreViewport.mjs`. Component, cursor, viewer, Layers and workspace tests passed; viewer-return medians were 62.9/70.0 ms (max 106.1/76.7 ms). Workspace host activation/deactivation moved to `MidiEditorHostContext.mjs`, preserving lazy toolbar dropdown invalidation; viewer, cursor, Layers and workspace tests passed, with 65.8/76.2 ms medians (max 99.3/82.9 ms). Both timing observations use a single process per size sequence.

The editor DOM, Mixer/Layers coordination and cancellable file-load path are now separate modules. Their browser checkpoints passed, including delayed loads, empty files, multi-document isolation, playback and Layers. Viewer-return medians were 97.1/76.9 ms for DOM, 65.3/71.8 ms for panels, and 73.3/72.6 ms for loading. A first per-instance state migration for score geometry passed cursor, viewer, Layers, application and workspace checks, with medians 66.0/68.3 ms (max 118.8/84.1 ms). A separate document/playback state migration is under validation; a focused state test checks independent arrays, maps and transport objects.

Document/playback and host lifecycle variables were migrated incrementally into a new per-instance `MidiEditorState.mjs`, with a test ensuring independent mutable maps, arrays, and transport. Each migration passed cursor, playback, Mixer, Layers, viewer and workspace browser checks; document-state viewer-return medians were 67.2/69.5 ms, lifecycle-state 67.5/73.7 ms. The temporary accessor adapters were then replaced by the shared per-editor state; component and viewer, cursor, playback, Mixer, Layers, application and workspace suites passed, with viewer-return medians 71.6/74.6 ms (max 104.5/107.7 ms). Mount/cleanup was extracted to `MidiEditorRenderer.mjs`; its functional checkpoint is passing and timing is pending.

The first score-controller extraction produced a regression: stale references in the moved pointer-handler installation were caught by cursor, application and workspace browser checks. The score renderer's catch block allowed notation to mount but skipped pointer registration. Those references were corrected to use the controller's state and deferred action provider, and the full affected browser suites and timing benchmark are being rerun. The failure is retained in `/tmp/nv-5c-score-controller-*.log` for this session.

The corrected score controller passed cursor, application, workspace, viewer, Mixer, Layers and playback browser suites. A focused `MidiScoreController.test.mjs` now asserts that score rendering installs pointer handlers; it passes. Viewer-return medians after correction were 77.6/75.9 ms (max 112.5/127.0 ms). Canonical-document coordination is now undergoing its checkpoint.

Final structural targets were reached after extracting document and track coordination and formatting the composition root: `MIDIeditor.mjs` has 150 code lines and `createToolbar.mjs` has 191. The final audit scanned 2,780 source files: 2,522 compliant and 258 pre-existing violations; there are no new violations and no dirty source file in the scan is at or above 200. One unrelated file (`LinkViewer.mjs`) required the audit's lexical fallback. All 24 selected component, loader, toolbar and panel tests passed. Relative and application-absolute static imports in 88 dirty JavaScript modules resolve.

The first final World Map browser attempt failed because the map close button was covered by the toolbar; multiple earlier checkpoints passed. The failure is recorded, and an isolated retry is planned after the current sequential MIDI matrix. The full three-failure Node workspace harness result remains documented above.

The final World Map retry passed after one covered-button failure. The final viewer, cursor, Mixer, Layers, playback, sample, browser, application and workspace suites passed. A 25-cycle no-snapshot stress run passed 107 checks; its heap and other raw data are in `nodevision-phase-5c-final-stress.json`. The separate heap-snapshot/listener run timed out after Chromium exited and did not produce snapshots. The four-size final viewer-return dispatch medians were 60.3/66.1/77.0/85.8 ms; final editor-return medians were 44.1/45.2/54.4/56.8 ms.

The final editor activation benchmark passed retained-SVG, no-refetch, no-reparse and no-score-reconstruction assertions. Second-animation-frame callback medians were 60.9/61.8/61.0/60.6 ms for 100/1,000/10,000/50,000 notes; this is not physical presentation timing. Dirty JavaScript source headers were checked, and all 88 dirty JavaScript modules parsed with their relative and application-absolute static imports resolving. No packaging build was run. Final results and remaining limitations are in `nodevision-phase-5c-modularization-report.md`.

The focused 24-file Node suite passed again on the current workspace. A refreshed source audit examined 2,822 files, with 2,564 compliant and the same 258 existing violations; no dirty application source in the scan is at or above 200 code lines. `git diff --check` passed.

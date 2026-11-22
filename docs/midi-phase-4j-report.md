# MIDI Phase 4J report

## Status

Phase 4J is not complete. The user's observed 5–10 second delay has not been reproduced or explained on their machine. The changes below remove a measured toolbar cost, deduplicate overlapping file requests, and repair a save/refresh race. They do not yet eliminate the second request in a sequential viewer-to-editor transition, or provide lazy auxiliary panels.

## Loading and ownership

`midiFileLoading.mjs` now keeps an in-flight request map keyed by the resolved asset URL. Consumers of an overlapping request get separate copies of validated bytes. Closing one consumer does not cancel another; the underlying request is aborted when no consumers remain. Failed and completed requests leave the map, explicit `force` starts a fresh request, and save notifications invalidate the lookup. There is no persistent completed-byte cache and no shared mutable parsed document. This conservative design avoids serving old content after an external change but means a viewer followed by a new editor still incurs a second request and parse. An external modification while a read is in flight cannot be detected without a fresh request; explicit fresh loads and save refreshes bypass or invalidate pending work.

The loader retains byte-preserving `arrayBuffer()` handling and Phase 4I classifications for network, HTTP, empty, truncated, HTML/JSON, base64 and unsupported RMID responses. The user's original invalid-header file was unavailable; its cause remains unknown. No claims of universal MIDI support are made.

Direct MIDI saves now emit the existing saved-file event after successful persistence; toolbar saves emit it once through their existing wrapper. This allows hidden viewers to refresh on activation and invalidates in-flight lookup after a save. A race in the viewer refresh scheduler could leave that refresh pending if activation occurred while the prior task was finishing; it now reschedules pending work. Browser tests exercise this path. Failed saves do not issue the notification.

## Workspace and performance

The editor's score is constructed before the MIDI mode layout is awaited, but this ordering does not establish browser presentation or input readiness. Auxiliary File Manager and keyboard panels remain eagerly mounted. Existing 4I work keeps new auxiliary panels from replacing the global active editor context and reuses an existing MIDI layout. Lazy or nonblocking initialization remains future work.

The initial generic graphical-tab context previously rebuilt toolbar dropdowns immediately before MIDI initialization, despite the MIDI path subsequently publishing its own state. It now skips dropdown rebuilding for MIDI. A controlled implementation-variant comparison alternated three fresh browser processes per variant, using the same current tree except for this single dropdown behavior. Fixed viewport and disposable authenticated runtime were used. The 1,000-note trial followed the 100-note trial within each process. Times are milliseconds; samples include instrumentation and are not physical presentation times.

| Notes | First editor opening, before | First editor opening, after | First toolbar update, before | First toolbar update, after |
| --- | --- | --- | --- | --- |
| 100 | 750, 971, 867 | 440, 498, 419 | 183, 277, 162 | 13, 17, 13 |
| 1,000 | 583, 783, 643 | 433, 273, 289 | 333, 423, 404 | 35, 34, 21 |

These samples support investigating the removed toolbar work but are too few for p95 and do not establish performance on the affected device. Raw results and activation stacks: [toolbar trials](midi-phase-4j-toolbar-trials.json). A separate single 100/1,000/10,000/50,000-note baseline recorded viewer opens of 1,003/519/638/767 ms and editor opens of 1,256/609/759/1,106 ms; those are not paired with the table. First mode layout in that run took 173 ms, including approximately 80 ms File Manager and 24 ms virtual keyboard setup. The benchmark does not isolate every parsing, VexFlow, browser layout, paint, or input-ready stage; see the Phase 4I report and raw records for earlier trace details.

## Verification and lifecycle

The following were run successfully:

- `node ApplicationSystem/public/utils/midiFileLoading.test.mjs` — byte integrity, invalid input, shared concurrent requests, cancellation, forced refresh, invalidation and retry.
- `node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/utils/midiFileLoading.test.mjs ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/*.test.mjs ApplicationSystem/public/panels/panelTabContextRegression.test.mjs ApplicationSystem/public/panels/panelTabsLifecycle.test.mjs` — loader, model, layout and tab tests.
- `node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/ToolbarCallbacks/file/saveFile/SaveFailure.test.mjs` — save failure behavior.
- `node scripts/test-midi-viewer-phase-4i.mjs`, `node scripts/test-midi-workspace.mjs`, and `node scripts/test-midi-browser.mjs` with disposable loopback servers — viewer/editor identity, delayed loading, dirty state, undo/redo, server-backed save and browser rendering. The viewer test includes one direct-save notification and hidden-view refresh.

The in-flight map does not retain completed files. The cancellation and refresh tests cover bounded request ownership, but no new long-session heap snapshot analysis or proof of no leaks has been completed. Phase 4I documents two unrelated panel Node test-harness failures and its listener/heap limitations. No real-world MIDI file was available for this phase.

## Remaining work and affected-machine diagnostics

1. Capture the actual 5–10 second workflow on the affected machine; use the opt-in Console commands and Performance trace steps in [Phase 4I diagnostics](midi-phase-4i-report.md). Review the trace for private paths before sharing.
2. Design version-validated sequential byte reuse and test external changes, explicit reload, concurrent cancellation, save/reopen and unsaved state. Do not cache based only on displayed filename.
3. Profile first usable interaction and safe deferred auxiliary initialization, including switching/closing during initialization; characterize browser long tasks, layout, paint and input-to-presentation.
4. Expand independent paired trials to large, dense and authorized real MIDI files, and run longer listener and heap tests. Current samples do not justify p95 or a claim that the user's problem is resolved.

A follow-up `NV_MIDI_STRESS=1 NV_MIDI_STRESS_CYCLES=12 node scripts/test-midi-workspace.mjs` passed its edit and 12-cycle open/close checks. Its reported heap was 12,049,638 bytes before and 12,177,378 bytes at the final cycle after explicit collection. The short run does not establish absence of leaks and did not capture listener counts in this configuration.

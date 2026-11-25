# MIDI performance audit — November 23, 2026

## Verdict and scope

**Regression detected and corrected** for returning from an unchanged graphical MIDI editor to a MIDI viewer in the tested headless workspace. This conclusion applies to the synthetic fixtures, browser, and input-dispatch boundaries below. It does not establish that all workflows are regression-free, or explain the user's previously reported 5–10 second desktop delay. Physical presentation, actual audio output, and the user's desktop remain unverified.

The previous standards audit left `MIDIeditor.mjs` and `createToolbar.mjs` over the project line limit; this performance repair does not resolve that separate work. No user music files were used or modified.

## Changes examined and impact map

The comparison baseline is committed revision `4c738ff` (November 23, 05:49 EST), extracted with `git archive` into a disposable directory; the current side includes the uncommitted workspace. Commit timestamps cannot establish when every change was written. The working tree adds cursor and editing controls, instrument and track assignment, mixer, Layers, polyphonic playback, sampled instrument libraries and virtual-keyboard audio, and changes toolbar configuration and activation. The shared toolbar was also split into helper modules in the immediately preceding standards audit. `ViewMidi.mjs` itself is unchanged relative to the baseline.

| Subsystem | Potential effects and inspection |
| --- | --- |
| Editor document and score | Canonical parsing and indexes run at first load; track selection rebuilds the selected track's score. The cursor changes selection and mounted note styling. |
| Mixer and Layers | Mixer state and hidden panel shell are created at load; mixer rows are built on first opening. Layers is registered at load. Track selection can legitimately reformat the selected track. |
| Playback and libraries | The engine and provider are constructed at load, but `AudioContext`, audio nodes, timeline and sample preparation are deferred to playback or preview. Playback uses a 25 ms timer while running; stop clears it. `seek` and preview can construct timelines synchronously. Library preferences have their own initialization and require further profiling. |
| Viewer | Separate `FileViewers/ViewMidi.mjs` imports viewer parsing, piano roll, staff and viewer playback, not the editor Mixer, Layers, or playback-engine modules. The viewer still uses its own playback implementation. |
| Workspace and toolbar | Editor deactivation changed to publish Default mode before viewer activation. A default full dropdown rebuild in that intermediate update caused the measured regression below. |

This is a code-path assessment, not a comprehensive proof of the absence of indirect imports, background listeners, or lifecycle leaks.

## Environment and historical evidence

Tests ran on Linux x86-64, Intel Core i3-1315U (8 logical CPUs), approximately 3.8 GiB RAM, Node v24.21.0, Chromium 156.0.8078.47 headless. The scripts create an authenticated disposable local Nodevision application and notebook, use a 1200 × 900 window, and start fresh browser processes. There is no authorized real-world score in this audit.

Phase 4G documented per-editor isolation, virtualized scores and reduced toolbar/listener churn; its short heap runs did not prove leak freedom. Phase 4H reduced activation and resize work, measuring frame callbacks rather than verified display presentation. Phase 4I separated viewer/editor measurements and bounded staff previews at 128 notes per page; its single opening observations varied widely. Phase 4J reported 100-note first-editor opening of 419–498 ms and 1,000-note opening of 273–433 ms over three exploratory samples after the toolbar change; first toolbar updates were 13–17 ms and 21–35 ms respectively. Phase 4J explicitly remained incomplete for the reported 5–10 second delay. Different trial designs, instrumentation and machine conditions prevent direct numerical claims against those historical reports.

## Matched viewer and editor comparison

`benchmark-midi-phase-4i.mjs` ran against the clean archived baseline, the current tree before repair, and the current tree after repair. Each variant used a fresh process; each size was opened once, then ten alternating viewer/editor tab clicks were measured within the same process. These ten correlated samples are not ten independent cold openings. The benchmark measures Chrome DevTools input dispatch; it does not wait for a guaranteed physical presentation. Its synthetic format-1 files have two tracks and a control event. Later sizes use progressively warmer workspace state. Runs were sequential, though the first attempted baseline overlapped a separate traced activation benchmark, Chromium exited, and the stalled attempt was stopped; it produced no usable result. The clean baseline below was rerun separately. No p95 is claimed.

| Notes | Baseline viewer return median (range), ms | Before repair median (range), ms | After repair median (range), ms | After repair editor return median (range), ms |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 49.5 (41.1–78.7) | 251.8 (238.6–317.4) | 68.0 (58.3–109.0) | 55.0 (34.1–70.9) |
| 1,000 | 54.2 (44.5–64.6) | 341.1 (321.4–446.5) | 80.7 (64.5–89.5) | 50.1 (43.4–81.7) |
| 10,000 | not measured | 398.9 (381.7–443.7) | not measured | not measured |
| 50,000 | not measured | 472.0 (461.9–523.8) | not measured | not measured |

Single opening values are exploratory: pre-repair viewer opens were 822/727/775/1,082 ms for 100/1,000/10,000/50,000 notes; editor opens after each viewer were 503/181/278/548 ms. Post-repair viewer opens for 100/1,000 were 675/428 ms and editor opens 388/185 ms. They include different cache and application initialization states and are not sufficient to identify an opening regression. The viewer kept its DOM root on return; two initial fetches per fixture reflect separate viewer and editor first loads, not proof of any subsequent refetch. The number of `.vf-stavenote` elements reached 255 for large previews; this selector counts VexFlow elements, not 255 distinct MIDI notes.

Activation profiling showed two toolbar updates during the slow return. For an example 1,000-note trial, the first consumed 286 ms; the baseline had one update of 26 ms. The added intermediate Default-mode update eagerly rebuilt all dropdowns before the viewer immediately published its context. The repair retains the state update but sets `rebuildDropdowns: false`, invalidating dropdowns for lazy reconstruction. In the post-repair example the two updates took 22 ms and 30 ms. The viewer test now checks that the transition performs no eager dropdown rebuild. One process per variant and fixed scenario order limit statistical confidence; remaining overhead and range should be remeasured in more independent and randomized sessions.

A second post-repair process repeated the full four-size sequence. Viewer return medians (ranges) were 64.5 (56.2–100.3), 75.3 (63.5–96.1), 74.3 (62.6–94.9), and 85.2 (68.7–100.5) ms for 100, 1,000, 10,000 and 50,000 notes respectively. Editor return medians were 47.8, 48.2, 53.9 and 57.0 ms; the 50,000-note maximum was 126.6 ms. These are still ten correlated switches per size, with only one additional fresh process. [Four-size post-repair records](midi-performance-audit-2026-11-23-after-full.json).

Raw records: [baseline](midi-performance-audit-2026-11-23-baseline.json), [before repair](midi-performance-audit-2026-11-23-viewer.json), [after repair](midi-performance-audit-2026-11-23-after.json). Paths and stack traces refer only to disposable local benchmark fixtures.

## Editor activation, virtualization, and browser trace

A separate real-workspace activation run opened 100/1,000/10,000/50,000-note editor tabs and switched between them, File Manager, a virtual keyboard cell and text/image tabs. It checks retained SVG identity, no MIDI fetch, parse or score-layout stages on editor return, and no more than one toolbar update; those assertions passed. The first opening times were 1,203/298/363/622 ms in that single process. Ten tab-return second-animation-frame samples had medians around 61/61/84/73 ms; maxima were 97/95/2,153/1,050 ms. This run used tracing and overlapped the interrupted baseline and other work, so large outliers cannot be attributed to the product and should not be discarded or treated as normal latency. A callback after two animation frames is a proxy, not proof of pixels presented. [Raw activation samples](midi-performance-audit-2026-11-23-activation.json).

The captured trace covers the entire multi-scenario activation run, including unrelated transitions: 795 Layout events (2,524 ms aggregate), 1,548 UpdateLayoutTree events (1,100 ms), and 5,064 Paint events (2,062 ms). Events may nest and overlap; the aggregates cannot be assigned to a specific subsystem. No completed causal forced-layout analysis or physical presentation timestamp was obtained. The trace is in `/tmp/nv-midi-performance-audit-trace.json.gz` for local inspection.

The cursor test's 1,000 consecutive synthetic arrow-key dispatches had 0.4 ms median synchronous handler time for both 1,000- and 50,000-note files; these are correlated handler-only samples and say nothing about displayed frames. Five score systems were mounted in each case. This supports bounded virtualization and no full-score reconstruction during those cursor moves, not a general scroll or memory guarantee.

## Mixer, Layers, editing, and playback

The headless functional performance probes are single observations, not repeated comparisons. Mixer open was 154 ms for its small multitrack fixture and 283 ms for 50,000 notes; slider handler times were 1.1 and 0.4 ms, with assertions that parse, score view, notation layout and mount stages did not run. Layers rename and add handlers took 135 and 134 ms in their fixture. Track add, rename, delete, undo and instrument editing are tested functionally, but not all have independent timing distributions. The cursor suite exercises actual toolbar actions, selection, insertion, backspace and undo/redo. More representative UI click-to-paint timings, including multiselect, track changes and real playback while interacting, remain necessary.

Playback tests exercise real Web Audio transport as well as deterministic fake audio, independent voices, mixer controls, pause/seek/stop and bounded lookahead. The workload probe waits at least 70 ms after starting; total elapsed was 74/74/85/111 ms for 100/1,000/10,000/50,000 notes and therefore is not input-to-sound latency. It observed four active voices and 12 oscillators in each case and asserted no score formatting during the probe. Audio device output, intensive dense polyphony, and scheduler overhead under prolonged editing were not measured. A large-file playback or preview may synchronously construct a timeline and deserves a separate timed investigation.

## Lifecycle and limitations

See the functional results below for the 25-cycle workspace stress outcome. This does not cover 25 cycles of every viewer, Mixer, Layers, sample, and audio scenario. Heap values reflect caches as well as retained objects; no retained-object or detached-DOM analysis was completed, and no leak-freedom claim is supported. Listener counts, in-flight request counts, and audio-node counts across all cycles were not captured.

Zero-byte MIDI is exercised by the viewer/editor functional suite, independently from valid zero-note documents in the model tests, but neither has a repeated opening-latency distribution. Fixtures include multitrack, polyphonic, program, tempo and controller cases in functional tests; the opening benchmark is not a complete cross-product of those cases, sustain and empty tracks. No independent 10-process cold-opening distribution, broad mouse input-to-paint study, physical desktop, accessible real-world MIDI, comprehensive inactive-document profiling, or complete user-workflow memory study was obtained.

## Recommendations

1. Repeat randomized baseline/current and before/after trials in fresh processes, including cold opens, zero-byte and valid empty files, multiple tracks and large dense scores. Capture first usable input and presentation separately.
2. Profile and reproduce the reported 5–10 second delay on the affected desktop, including CPU, memory pressure, browser trace and workspace arrangement. Do not infer resolution from headless Chromium.
3. Extend interaction timing to real mouse and keyboard paths while playing, and profile synchronous timeline construction in seek and preview on large files.
4. Capture longer heap snapshots, listener/timer and audio resource counts across repeated viewer, editor, Layers, Mixer and playback lifecycles.
5. Complete the outstanding project standards refactoring separately without treating this targeted latency change as a substitute.

## Functional regression results

- The MIDI loader, component/model and panel context/lifecycle command passed 15 test files: `node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/utils/midiFileLoading.test.mjs ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/*.test.mjs ApplicationSystem/public/panels/panelTabContextRegression.test.mjs ApplicationSystem/public/panels/panelTabsLifecycle.test.mjs`.
- `scripts/test-midi-cursor.mjs`, `test-midi-mixer.mjs`, `test-midi-layers.mjs`, `test-midi-playback.mjs`, `test-midi-samples.mjs`, `test-midi-browser.mjs`, and `test-midi-application.mjs` passed against disposable local servers.
- `NV_MIDI_STRESS=1 NV_MIDI_STRESS_CYCLES=25 node scripts/test-midi-workspace.mjs` passed 107 assertions. After explicit collection, reported heap was 70,992,064 bytes before the stress section, 71,261,728 after cycle one and 71,385,723 after cycle 25. The workspace's large-score scroll probes reported 100 and 104 mounted note elements at 10,000 and 50,000 notes. These values are short-run observations, not leak or latency guarantees.
- `scripts/test-midi-viewer-phase-4i.mjs` initially failed because its empty-score test expected the removed in-editor Insert Note button. A second attempt exposed obsolete keyboard focus and deletion assumptions. The test was updated to use the current Insert menu, focus the score before shortcuts and use cursor Backspace. Its final run passed 25 viewer and 27 empty-document checks, including the new dropdown regression assertion. This does not establish physical input timing.
- `git diff --check` and syntax checks passed. [Functional probe data](midi-performance-audit-2026-11-23-functional.json) contains the successful cursor, mixer, Layers, playback, sample and workspace output.

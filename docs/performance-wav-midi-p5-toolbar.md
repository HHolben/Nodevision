# P5: toolbar construction and retained editor activation

## Executive summary

The measured WAV toolbar cost is dominated by eager rebuilding of hidden dropdowns, not the visible-toolbar filter or main-button construction. The existing markers show a median 259.4 ms per WAV editor update in dropdown rebuilding, versus 5.7 ms filtering and 5.3 ms building the visible toolbar in the initial Layers-closed run. MIDI editing uses the existing deferred-dropdown option and did not execute that eager rebuild in the same scenario. A detailed diagnostic observed 1,202 item-state evaluations across two WAV updates, versus 25 in one MIDI update. These are instrumented, synthetic-workspace observations, not a comprehensive browser trace.

The narrowly scoped change resolves the active file path once per toolbar-item evaluation and passes it to the file-type checks, reusing HTML/PDF checks within that same call. It does not cache state between items or toolbar updates, change dropdown construction, or remove the lifecycle callback. A browser structural check limits repeated reads of the active editor path, and checks that changing CSV to WAV changes the resulting toolbar condition. No reliable timing improvement can be established from the available runs: baseline and after ranges overlap, and the more heavily instrumented diagnostic was variable. The change eliminates demonstrable repeated path resolution within a synchronous evaluation, but should not be represented as solving the dominant dropdown rebuild cost.

## Method and measurement boundaries

2026-11-25; Linux x86-64 KVM, Intel i3-1315U (8 exposed CPUs), Node 24.21.0, Chromium 156.0.8078.47 headless with its normal sandbox, 1200×900. Loopback and browser ran in an approved elevated process after the managed sandbox's loopback restriction. The disposable workspace opened a 100,000-frame stereo PCM WAV and a 100-note MIDI viewer/editor; both panels were retained. It ran ten fixed-order `HTMLElement.click()` tab activations with Layers closed, then ten with the shared Layers panel open through MIDI's supported action. The same click-to-two-animation-frame endpoint was used for both formats. Synthetic `.click()` runs the tab click handler but does not reproduce a complete trusted pointer sequence. Two callbacks do not prove physical presentation or completed input. An independent follow-up run exercised actual WAV zoom, WAV Layers transformation, MIDI track selection, independent WAV editor tabs, and active/inactive closing; these are correctness checks, not timed input-to-interaction distributions.

The lower-overhead run still wraps exported toolbar/waveform functions and enables the existing timestamped toolbar stage probe, but does not collect a stack on each call. The detailed run additionally wraps each `getToolbarItemState` invocation and uses two correlated switches per condition; its overhead was not calibrated. One fresh process per before/after variant and fixed Layers order leave substantial environmental and warm-up variability. P4's stack-instrumented results are not a controlled measurement of instrumentation overhead; the detailed and low-stack runs differed in workload and timing, so a reliable overhead percentage cannot be inferred. [Measurements](performance-wav-midi-p5-measurements.json) retain the low-stack samples and aggregated diagnostic item counts; the full detailed records can be regenerated with the scripts below.

The follow-up below adds million/five-million-frame WAV and large-MIDI activation samples and a whole-run browser trace. Physical DevTools pointer dispatch, randomized independent runs, per-transition layout attribution and a complete provider timing matrix were not obtained. The action-to-completed-input and first-dropdown-open *before/after* distributions, long tasks and cache memory were not measured. These omissions limit conclusions about actual user-perceived latency.

## Baseline construction breakdown

The existing `toolbar:updateToolbarState` markers bracket clearing, eager dropdown construction, filtering and building the main toolbar. For Layers-closed WAV editor activation, the 20 measured update calls across ten switches had these medians:

| Marked section | Median per call | Interpretation |
| --- | ---: | --- |
| After clear → after eager dropdown rebuild | 259.4 ms | All configured prebuilt dropdowns, including hidden entries |
| After dropdown rebuild → after filter | 5.7 ms | Main toolbar visibility filter |
| After filter → after main-toolbar build | 5.3 ms | Main-toolbar construction |
| Update start → end | 274.7 ms | Inclusive marker interval |

Markers surround larger blocks and do not independently isolate icon construction, DOM allocation, event listeners, style, layout, provider operations or the cost of configuration lookup. Configuration JSON is loaded by `createToolbar` before these updates; loading and parsing were not retimed. `ensureGlobalToolbarHeightObserver` reads geometry, so layout may contribute, but no trace establishes how much. Active file and editor contexts are resolved inside item-state evaluation, and the detailed run recorded 1,202 item-state calls and 348–405 ms aggregate across the two WAV updates for two closed-Layers switches. The same diagnostic recorded 25 calls and 9–12 ms per MIDI editor switch. Item times occur inside toolbar times and cannot be added to them. More granular custom-condition, file-context, icon and listener timings were not available.

Generic WAV activation uses `GraphicalEditing` and defaults to synchronous `rebuildPrebuiltDropdowns`; MIDI activation uses `MIDIediting` and existing `rebuildDropdowns: false`, which marks dropdowns dirty for later rebuilding. The different amount of eager menu work, not a demonstrated WAV decoding cost, explains much of the observed difference. Counts are for the benchmark's current configuration and fixture, not a universal upper bound. The one observed Insert dropdown opening after the change completed its synchronous mouseenter handler in 11.7 ms; there was no comparable before distribution. No additional work was moved from initialization to menu opening by this change.

## Changes and lifecycle analysis

`toolbarItemState.mjs` now resolves the path once at the start of each `getToolbarItemState` call, reuses that path for INO, HTML, PDF, CSV, SVG and EPUB checks, and reuses the HTML/PDF booleans for readable-page classification. `toolbarFileContext.mjs` helpers accept an optional already-resolved path; callers that omit it retain their original resolution behavior. Context is rebuilt for the next item evaluation, so file changes, editor mode, active panel, selection, actions and externally supplied resolvers are not globally cached. The directory check still examines the File Manager, and independent item evaluations still perform it when needed. Dynamic custom conditions still run normally.

The remaining two WAV toolbar updates arise from tab-context host activation and subsequent content lifecycle host activation, as traced in P4. The lifecycle hook also restores the host and registers its live content provider. Between the two updates, panel notifications and lifecycle processing can affect state or capabilities; this investigation did not prove full toolbar equivalence for every editor and event path. Both updates and lifecycle responsibilities remain intact. No lazy-dropdown change was made: merely marking dropdowns dirty in the second update could shift the same work to the first menu opening, and a safely reusable equivalence condition has not been established.

The structural test exercises changing editor/viewer precedence, CSV, PDF, HTML and folder context. In the workspace, the same item condition changes when the active file changes from CSV to WAV; a getter-based check verifies that a single evaluation reads the active editor path at most three times including the state copy and `requiresFile` check. It does not prove that all possible third-party custom resolvers are side-effect-free. Toolbar state remains independently evaluated for each item.

## Before and after workspace observations

Click-to-second-callback milliseconds, n=10 correlated switches, min / median / max. At n=10 the nearest-rank p95 is the maximum. The baseline and after were single separate processes. These numbers are not a user-input-to-successful-edit measure.

| Layers | Target | Before | After | Toolbar updates per activation |
| --- | --- | --- | --- | --- |
| Closed | WAV viewer | 280.4 / 373.4 / 616.5 | 240.1 / 314.0 / 699.1 | 2 → 2 |
| Closed | WAV editor | 525.3 / 630.0 / 813.7 | 435.3 / 584.2 / 862.4 | 2 → 2 |
| Closed | MIDI viewer | 44.5 / 52.4 / 71.2 | 41.2 / 66.5 / 126.9 | 1 → 1 |
| Closed | MIDI editor | 45.1 / 65.2 / 88.1 | 49.7 / 68.6 / 133.8 | 1 → 1 |
| Open | WAV viewer | 248.1 / 290.7 / 341.1 | 220.6 / 273.8 / 395.3 | 2 → 2 |
| Open | WAV editor | 501.4 / 534.4 / 728.8 | 410.3 / 527.8 / 653.2 | 2 → 2 |
| Open | MIDI viewer | 42.3 / 55.3 / 80.6 | 39.3 / 50.9 / 103.3 | 1 → 1 |
| Open | MIDI editor | 43.3 / 50.0 / 62.7 | 33.8 / 47.9 / 107.2 | 1 → 1 |

For closed-Layers WAV editor switches, median total instrumented toolbar time was 598.1 ms before and 530.6 ms after; median marked eager-dropdown construction per update was 259.4 and 240.0 ms. The detailed two-switch run reported item evaluation totals of 348/405 ms before and 448/372 ms after. The range overlap and different conditions do not support attributing a speedup or ruling out a regression; MIDI viewer median and several maxima were higher after. The post-change browser probe retained the same WAV canvas and MIDI SVG and observed no JavaScript source fetches during measured switches. It did not instrument all MIDI parses, playback creation, redraws or long tasks.

## Layers, layout and ownership

The shared panel was opened using the existing MIDI Layers action and switched along with the editors. The browser checks WAV transformation controls and MIDI track selection, and the existing MIDI Layers browser suite covers track and mixer state. This phase did not measure provider discovery, attach/detach, enumeration, property construction or provider rebuild durations. MutationObserver callback counts do not supply those values. No claim is made that hidden Layers work is absent. Same-provider, another WAV provider, MIDI and SVG/HTML comparisons remain to be measured, and no Layers optimization was introduced.

The available markers identify the synchronous dropdown block but cannot distinguish DOM construction, forced style/layout or external context lookups. A follow-up whole-run Chromium trace is summarized below; its events cannot be assigned to individual subsystems or transitions. P3 hidden-to-visible waveform rendering and resizing behavior remain unchanged and are exercised in the WAV browser suite. The benchmark's actual-user input sequence, detailed layout costs and exact provider ownership during every transition remain open questions.

## Validation and reproduction

- Waveform, WAV, CSV, MIDI components, shared Layers, ModuleMapLoader, toolbar and panel lifecycle Node command below: **35 test files passed**.
- `node scripts/test-wav-w4a-browser.mjs`: **75 checks passed**; output was muted and actual audible playback was not tested.
- Existing disposable MIDI workspace and Layers browser tests, with only their hardcoded `--no-sandbox` removed in temporary copies and relative imports redirected: **80 and 33 checks passed** respectively.
- `node scripts/p5-toolbar-workspace.mjs` runs the low-stack probe with current code. `node scripts/p5-toolbar-detail-workspace.mjs` adds per-item timing and uses two cycles. `node scripts/p5-toolbar-verify-workspace.mjs` checks dropdown behavior, refreshed CSV/WAV conditions, Layers controls, two WAV editor sessions and active/inactive closing. They require local loopback permission and a functioning normal Chromium sandbox. The before results were captured before the application change.

```sh
node --import ./scripts/register-browser-test-imports.mjs --test \
  ApplicationSystem/public/PanelInstances/Common/Waveform/**/*.test.mjs \
  ApplicationSystem/public/PanelInstances/Common/Waveform/*.test.mjs \
  ApplicationSystem/public/PanelInstances/Common/Layers/*.test.mjs \
  ApplicationSystem/public/PanelInstances/ModuleMapLoader.test.mjs \
  ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/*.test.mjs \
  ApplicationSystem/public/utils/midiFileLoading.test.mjs \
  ApplicationSystem/public/panels/panelTabContextRegression.test.mjs \
  ApplicationSystem/public/panels/panelTabsLifecycle.test.mjs \
  ApplicationSystem/public/panels/toolbarConditions.test.mjs \
  ApplicationSystem/public/panels/toolbarFileContext.test.mjs
```

## Files, standards and next phase

Application changes are in `panels/toolbarFileContext.mjs` and `panels/toolbarItemState.mjs`. The new `toolbarFileContext.test.mjs` and an adjustment to the existing toolbar source assertion cover the optional resolved path. The six `scripts/p5-toolbar-*` diagnostic files, this report and the measurement JSON were added. Changed application files remain below 200 nonblank, noncomment lines. No external runtime dependency, global source cache, playback change or commit was introduced. Existing unrelated work remains present; `git diff --check` passed.

The dominant measured opportunity remains redundant or eager hidden-dropdown work. A next phase should first establish a safe, event-aware lifecycle equivalence or menu-reuse contract and measure first dropdown opening, dynamic conditions, user interactions and provider context under multiple independent processes. The current results do not justify prioritizing a global immutable WAV/MIDI source cache ahead of this retained-activation bottleneck. Initial viewer/editor construction does repeat retrieval and decoding, but source reuse still needs version identity, invalidation, ownership and demonstrated benefit. Do not implement either broader change from these measurements alone.

## Follow-up: larger fixtures, instrumentation and Layers (November 25)

A repeat request supplied the same P5 specification. The existing workspace harness was extended with fixture selection, a wrapper-free comparison mode, optional synchronous Layers probes and an optional Chromium trace. These runs use the current, already-optimized tree; they are not new before/after comparisons. They use the same synthetic tab clicks and two-callback boundary described above. Ten correlated samples per cell are reported as min / median / max in milliseconds.

| Fixture / instrumentation | Layers | Target | Min / median / max |
| --- | --- | --- | --- |
| 1m stereo WAV / 1k MIDI, stage probes | Closed | WAV viewer | 249.3 / 282.1 / 332.3 |
| 1m stereo WAV / 1k MIDI, stage probes | Closed | WAV editor | 461.2 / 501.9 / 630.9 |
| 1m stereo WAV / 1k MIDI, stage probes | Closed | MIDI viewer | 47.5 / 54.7 / 67.2 |
| 1m stereo WAV / 1k MIDI, stage probes | Closed | MIDI editor | 57.8 / 66.0 / 92.1 |
| 1m stereo WAV / 1k MIDI, no function wrappers or stage probes | Closed | WAV editor | 465.6 / 547.3 / 664.6 |
| 1m stereo WAV / 1k MIDI, no function wrappers or stage probes | Closed | MIDI editor | 64.1 / 66.5 / 83.0 |
| 1m stereo WAV / 1k MIDI, stage probes | Open | WAV editor | 457.8 / 495.4 / 525.9 |
| 1m stereo WAV / 1k MIDI, stage probes | Open | MIDI editor | 42.2 / 52.7 / 78.4 |
| 1m stereo WAV / 1k MIDI, no function wrappers or stage probes | Open | WAV editor | 466.3 / 531.3 / 740.1 |
| 1m stereo WAV / 1k MIDI, no function wrappers or stage probes | Open | MIDI editor | 48.5 / 52.2 / 84.7 |
| 5m stereo WAV / 50k MIDI, stage probes | Closed | WAV viewer | 249.0 / 314.8 / 364.6 |
| 5m stereo WAV / 50k MIDI, stage probes | Closed | WAV editor | 442.9 / 513.5 / 996.1 |
| 5m stereo WAV / 50k MIDI, stage probes | Closed | MIDI viewer | 42.1 / 54.6 / 131.7 |
| 5m stereo WAV / 50k MIDI, stage probes | Closed | MIDI editor | 61.2 / 80.8 / 96.5 |
| 5m stereo WAV / 50k MIDI, stage probes | Open | WAV editor | 449.5 / 475.0 / 750.6 |
| 5m stereo WAV / 50k MIDI, stage probes | Open | MIDI editor | 118.2 / 138.2 / 158.7 |

The unwrapped run still includes the harness, synthetic click, fetch observer and animation-frame timing; it is not entirely uninstrumented. It was slower than the stage-probe run in several cases, so the separate-process measurements do not support a numerical estimate of probe overhead. The 5m WAV run also clicked the zoom control, waited for two frames and verified that the canvas image changed. This one observation took 712.9 ms **including canvas serialization after the click**; it is not a clean input-to-paint latency or a repeated interaction distribution.

In a separate 1m/1k process, diagnostic wrappers timed the synchronous portion of actual Layers setup, provider discovery and `attachHost`. With Layers open, ten WAV editor activations produced 20 setup and 20 waveform-attachment calls, with medians 0.9 ms and 0.6 ms per call respectively. Ten MIDI editor activations produced ten setup and ten MIDI-attachment calls, with medians 2.9 ms and 2.4 ms. Provider discovery medians rounded to 0.0 ms; the maximum recorded was 0.2 ms. WAV and MIDI viewer activations each produced ten setup/attach calls, selecting the `metaworld` fallback in this workspace; median attachment times were 0.15 and 0.1 ms. The two WAV-editor calls per activation are observed invocations, not proof that both attach the identical provider instance or that either can be safely omitted. Setup durations include discovery and attachment and must not be added to their substage timings. Enumeration, row creation, property construction, cleanup, same-provider-only and SVG/HTML switching were not separated. An initial async wrapper included unrelated microtask waiting; its inflated values were discarded, and the reported values come from the corrected synchronous wrapper.

A separate Chromium `devtools.timeline` trace covers the **entire** medium-fixture session, including setup, all transitions and verification. It contained 468 complete Layout events (998.6 ms aggregate; maximum 35.1 ms), 603 UpdateLayoutTree events (750.8 ms aggregate; maximum 36.3 ms), and 2,524 Paint events (445.0 ms aggregate; maximum 4.7 ms). Events can overlap or nest; the totals are not additive and cannot be attributed to toolbar construction or a single activation without a causal trace analysis. Long-task and forced-layout attribution remain unresolved. The trace was retained at `/tmp/nv-p5-layers-trace.json.gz` during this investigation; it can be regenerated with the command below.

```sh
NV_P5_WAV=p2-1000000.wav NV_P5_MIDI=midi-1000.mid node scripts/p5-toolbar-workspace.mjs
NV_P5_WAV=p2-1000000.wav NV_P5_MIDI=midi-1000.mid NV_P5_PLAIN=1 node scripts/p5-toolbar-workspace.mjs
NV_P5_WAV=p2-5000000.wav NV_P5_MIDI=midi-50000.mid node scripts/p5-toolbar-workspace.mjs
NV_P5_WAV=p2-1000000.wav NV_P5_MIDI=midi-1000.mid NV_P5_LAYER_PROBE=1 node scripts/p5-toolbar-workspace.mjs
NV_P5_WAV=p2-1000000.wav NV_P5_MIDI=midi-1000.mid NV_P5_LAYER_PROBE=1 NV_P5_TRACE=/tmp/nv-p5-trace.json.gz node scripts/p5-toolbar-workspace.mjs
```

These follow-up results strengthen fixture and provider coverage but do not supply trusted pointer events, repeated completed interactions, a randomized multi-process overhead estimate, or per-transition layout attribution. The existing application optimization and its measured evidence are unchanged.

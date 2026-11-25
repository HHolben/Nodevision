# WAV and MIDI viewer/editor performance investigation

Follow-up: [P2 workspace transition measurements](performance-wav-midi-p2-transitions.md).

## Executive summary

Current measurements identify substantial synchronous WAV work for large sources: decoding 5 million stereo frames took 90–105 ms and a separate full-channel reduction took 65 ms in two isolated Chromium runs. Complete isolated viewer loads for that fixture took 567–700 ms. These are measurements of the current tree, not a prediction of full-workspace transitions. WAV viewer and editor each construct their own preview, fetch and decode; independent edit state is necessary, but independent immutable source data might not be. Actual transition request counts were not measured.

In a disposable full workspace, the MIDI editor activation benchmark retained the initialized score on return and asserted no MIDI fetch, parse or layout on these returns. Editor first-opening observations increase for the largest synthetic file, but do not form comparable cold-start distributions. MIDI viewer and editor parsing paths are independent; the loader shares only simultaneous in-flight requests and copies bytes for consumers. A settled viewer load does not provide a completed-response cache to the editor.

A toolbar source-pattern regression test fails in the existing tree: the expected lazy-refresh call exists, but its indentation differs from the test's regular expression. This investigation did not alter application source. The complete WAV/MIDI opening and transition matrix, layer-open comparisons, and a full memory-retention study remain **unmeasured**; this report is a partial investigation, not evidence that those paths are fast or leak-free.

## Environment and method

2026-11-24, Linux x86-64 kernel 7.1.5, virtualized Intel Core i3-1315U, 8 logical CPUs, Node v24.21.0, headless Chromium 156.0.8078.47. Chromium ran with its normal sandbox. Tests used temporary loopback servers and disposable runtime directories; no user documents or physical instruments were used. WAV is the existing isolated panel harness, not the actual workspace. MIDI uses the actual application, panel manager, toolbar and tabs in a disposable authenticated workspace, but opens editor tabs through workspace APIs rather than a File Manager click. One process uses a fresh browser/profile; within it modules and files progressively warm. MIDI activation instrumentation collects records, stack traces, fetches, long tasks and two animation-frame callbacks; its overhead was not independently measured. WAV uses polling and two animation-frame callbacks, so its times include wait and frame scheduling and do not prove physical presentation. Synchronous decode/reduction timings use `performance.now()` directly. The instrumentation cannot separate all JavaScript, network, style/layout and paint costs. A concurrent initial repeat timed out at the unrelated non-WAV viewer check and was discarded; its measurements were not emitted. Two successful WAV runs followed, one during concurrent MIDI work and the second alone.

### Fixtures

WAV fixtures are generated deterministically by `scripts/wav-w4a-fixtures.mjs`: 16-bit little-endian PCM, 48 kHz, tones, no disk documents. File size is `44 + 2 × channels × frames` bytes. The size benchmark includes 100,000 mono/stereo (2.083 s, 200,044/400,044 bytes), 1,000,000 mono/stereo (20.833 s, 2,000,044/4,000,044 bytes), and 5,000,000 mono/stereo (104.167 s, 10,000,044/20,000,044 bytes). The functional harness also tests 4,800-frame mono, stereo and four-channel (0.1 s, 9,644/19,244/38,444 bytes). The four-channel fixture was not separately timed.

The MIDI activation script generates format-1, two-track 480-ticks/quarter files with 100, 1,000, 10,000 and 50,000 sequential notes, a second metadata/control track and no explicit tempo changes or program assignment. Each note has a note-on and note-off, so event count is approximately twice the note count plus a few metadata events; file size is `8 × notes + 52` bytes. Assuming the MIDI default 500,000 µs/quarter, their approximate durations are 5, 50, 500 and 2,500 s plus the end-of-track delay. This fixture does not characterize dense overlapping notes, instrument count, tempo changes, or independent effects of duration and track count. The script also generates a dense multitrack file, but this activation measurement does not open it. Do not generalize the note-count timings to arbitrary scores.

## Execution paths and ownership

```text
File Manager selection → file/path context and ModuleMapLoader
 → FileViewParts/RenderFile (extension, module import, renderFile)
 → ViewAudio → native <audio> + WavViewer → WavPreview
 → fetch + arrayBuffer → decodeWav → layers → viewport/overview
 → scheduled Canvas trace drawing
```

```text
Graphical editor request → UpdateGraphicalEditor → resolveEditorModule
 → dynamic import → SoundFamilyEditor → native <audio> + WavPreview
 → fetch + decodeWav → independent layers/viewport → Layers provider registration
```

```text
File Manager selection → FileViewParts/RenderFile → ViewMidi
 → fetchMidiFile → parseMIDI metadata + extractNoteRangesFromMIDI
 → piano roll + viewer playback wrapper + staff preview

Graphical editor request → UpdateGraphicalEditor → MIDIeditor
 → MidiEditorRenderer / MidiEditorLoad → fetchMidiFile
 → extractNotesForEditor/indexes → panels → renderSheetMusic → toolbar
```

`panels/createToolbar.mjs`, the panel/tab and Layers infrastructure, ModuleMapLoader, file context and dynamic imports are shared. MIDI and WAV parsing, documents, graphics and playback are format-specific. `UpdateGraphicalEditor` cleans a host when replacing its file, but an existing separate tab can retain its mounted editor. `ViewAudio` explicitly disposes its previous preview when rendering into the same host; whether viewer and editor coexist depends on the actual workspace arrangement. The particular viewer-to-editor and reverse mechanisms and exact disposal timing were not observed in this run; do not assume the same-host replacement behavior for all workspace transitions.

## Current benchmark results

### Isolated WAV (milliseconds; two fresh-browser processes)

| Operation / fixture | Run 1 | Run 2 | Boundary |
| --- | ---: | ---: | --- |
| Editor, 4,800 stereo frames | 261.7 | 166.4 | renderEditor through status ready; Layers panel already open |
| Viewer, 100,000 mono | 61.2 | 58.8 | renderFile through ready and two frame callbacks |
| Viewer, 100,000 stereo | 49.9 | 66.7 | same |
| Viewer, 1,000,000 mono | 116.7 | 99.5 | same |
| Viewer, 1,000,000 stereo | 162.8 | 154.4 | same |
| Viewer, 5,000,000 mono | 337.1 | 312.1 | same |
| Viewer, 5,000,000 stereo | 700.2 | 566.8 | same |
| decodeWav, 5,000,000 stereo | 104.9 | 90.0 | synchronous call only, bytes already fetched |
| reduceWaveform, one 5,000,000-frame channel | 65.1 | 65.2 | synchronous call only, 512 buckets |
| Viewer navigation | 26.6 | 26.6 | click through two callbacks |
| Resize | 46.0 | 43.6 | width change through callbacks |
| One / two / four visible layers | 24.2 / 36.1 / 30.5 | 29.3 / 33.0 / 33.5 | setTraces through callbacks; four layers share two source channels |

The viewport layer experiment is sequential, progressively warmed and frame-quantized; it does not establish a per-channel cost or compare four independent channels. Viewer loads occur after imports and earlier interactions, and in a fixed order; they are warm-module measurements with potentially warm browser/server state, not cold application openings. The editor and viewer fixtures and readiness boundaries differ. With two observations, p95 and conclusions about relative small-file speed are not meaningful. The timed decode and reduction are separate microbenchmarks, not additive decomposition of the viewer figure.

### MIDI workspace opening and activation

The full-workspace activation benchmark initially opened 100/1,000/10,000/50,000-note editor tabs in fixed order. In its first process the single opening observations were 1,503.9/285.6/267.3/505.5 ms respectively. The first includes workspace/module initialization, later files are warm; opening awaits the workspace API and does not independently prove first paint or responsiveness. It is not a cold-versus-warm matched comparison.

In the first process, three returns to each already initialized editor tab produced these pointerdown-to-second-animation-frame callback samples (ms): 100 notes 60.9, 61.9, 85.4; 1,000 notes 60.9, 62.8, 1,260.4; 10,000 notes 67.8, 75.5, 81.5; 50,000 notes 52.6, 79.0, 91.2. The 1,260.4 ms sample included a 1,226 ms long task; concurrent benchmark activity makes its cause uncertain. Do not discard it or attribute it to MIDI without a trace. One toolbar update occurred on each tested tab return. Assertions verified retained SVG identity and no MIDI fetch, parse, score-view, layout or mount on those returns. Existing-editor content clicks were approximately 26.5–45.8 ms with zero toolbar update, with different event paths and no physical-presentation guarantee. The benchmark's long-task observer captures long tasks in the observed interval, not their causal attribution.

A second fresh workspace process ran ten correlated tab returns per size. Results below are milliseconds from pointerdown to the second animation-frame callback; p95 uses nearest rank, which is the maximum at n=10. No long tasks were recorded in these 40 tab-return intervals, and each return had one toolbar update. Retained SVG and no fetch/reparse/layout assertions passed. The second process opened editors in 1,123.9/238.8/229.4/518.7 ms in fixed order; the same warm-up caveats apply.

| Notes | n | Minimum | Median | p95 | Maximum |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 10 | 43.9 | 60.1 | 82.7 | 82.7 |
| 1,000 | 10 | 45.1 | 60.5 | 77.6 | 77.6 |
| 10,000 | 10 | 44.2 | 60.3 | 78.3 | 78.3 |
| 50,000 | 10 | 47.7 | 59.2 | 77.2 | 77.2 |

These are repeated activations of retained tabs, not ten viewer/editor transitions or independent browser launches.

### Missing matrix and stage boundaries

No current measurements were obtained for full-workspace WAV viewer/editor opening, viewer-to-editor or editor-to-viewer transitions for either format, MIDI viewer opening, close, switching two files, reopening a file, Layers open versus closed, cold import versus cached response, input-to-render for all requested interactions, toolbar enumeration/layout, Layers discovery/rebuild cost, or comprehensive stage timings. Playback initialization latency and memory retained across ten viewer/editor open/close cycles were not measured. No comparisons in those categories should be inferred from the isolated data or editor tab activation. Historical MIDI transition and workspace figures in `docs/midi-performance-audit-2026-11-23.md` are useful context but were obtained using earlier code and different conditions; they are not current measurements.

## Duplicate work, responsiveness and resources

`WavPreview.load` fetches an array buffer, calls `decodeWav`, creates layers and a viewport for each instance. `Viewport.createWaveformViewport` constructs per-viewport overview and trace caches; initial `fitSource` requests a 512-bucket overview and the rendered visible range uses a separate trace reduction (`Viewport/RenderData.mjs`). `fitVisible` reuses the overview for the same channel within that viewport. Distinct decoded viewer/editor channel objects cannot use one another's per-instance cache. This demonstrates duplicate work opportunities in code, but not the number of actual transition invocations or their necessity under all layouts. The synchronous microbenchmarks above demonstrate that decode and full-source reduction can individually exceed the 50 ms long-task threshold; they are direct function durations, not independently observed Long Task entries.

WAV viewer and editor eagerly create HTML audio elements and set their sources independently of waveform fetching. Browser media requests and actual disk reads were not counted. The WAV functional harness deliberately replaces `AudioContext` with a throwing constructor for WAV and passes, supporting that this isolated WAV opening does not require Web Audio; actual audio playback was muted. MIDI viewer's `MidiViewerPlayback.mjs` creates an AudioContext when playback is requested, not when its wrapper is installed. Editor playback engine similarly lazily obtains an AudioContext; instrument and SoundFont requests and opening contribution were not measured in this run.

WAV preview disposal aborts pending fetches, disposes layers/viewport and drops the document; audio cleanup pauses and removes the source. MIDI viewer disposal aborts its request and destroys its playback context. The MIDI tab test shows deliberate retention of existing editor state and graphics, not disposal. The isolated WAV functional checks pass close during load, independent viewers and playback stop on disposal. These checks are not heap snapshots, listener inventories or proof of leak freedom. No resource-count slope was measured.

The MIDI loader (`utils/midiFileLoading.mjs`) shares an in-flight request for the same URL unless forced, deletes it when settled, and supplies each consumer `buffer.slice(0)`. Viewer metadata scanning and note-range extraction and editor document/index construction are separate. Therefore an editor opened after completed viewer retrieval normally invokes another request and parse; precise network/disk traffic and transition timing remain to be measured. Separate editable ownership is important even if a future design shares immutable data.

## Shared toolbar and Layers

`UpdateGraphicalEditor` updates toolbar context before module resolution; MIDI uses deferred dropdown rebuilding there. In the current activation probe there was one toolbar update per tab return and none for same-editor content clicks; per-call durations, item construction, layout, unrelated panel rebuilding and WAV behavior were not isolated. An existing source-text test fails at `panels/toolbarConditions.test.mjs:178`: its regex demands two spaces before `dropdown = refreshPrebuiltDropdownForAnchor(...)`, while the actual function uses four. The call exists in `toolbarDropdowns.mjs`; this failure alone neither proves nor disproves functional dropdown behavior. It was present before any investigation changes; the cause of the indentation change is not established.

`SoundFamilyEditor` registers a provider after waveform layers are created; `WavPreview` tears it down on replacement/disposal. The isolated harness opened Layers before WAV, verified provider discovery, assignments, transformations, duplication and cleanup behavior. Its editor timing includes Layers open; there is no matched closed-panel measurement, provider timing, rebuild count or hidden-panel cost. MIDI Layers uses its own provider and shared panel; this run did not measure provider attachment or switching overhead.

## Recommendations and phases

1. **Measurement infrastructure, shared:** Capture actual File Manager input and viewer/editor transitions with per-stage marks, network and media requests, toolbar/Layers counts, Long Task entries and browser trace; compare open/closed Layers and ten or more repeated cycles with randomized fresh processes. Keep tracing overhead quantified. This resolves the most consequential uncertainty before changes. Complexity moderate; risk low if instrumentation is disabled by default. Verify real activation, dirty-document guards and cleanup.
2. **WAV reduction and decoding:** Profile overview and visible-range scans with independent channels and shared-source layers. Consider reusing compatible reductions within an instance and separating immutable source from editable layer state. Evidence: the measured 90–105 ms decode and 65 ms single-channel reduction, and separate per-viewport caches. Expected benefit is reduced repeated work, not a quantified speedup. Complexity moderate; risks include stale data, incorrect extrema, transforms, source replacement and memory growth. Test impulses, boundaries, transforms, channel assignment, cache invalidation and independent editor ownership.
3. **Shared immutable input, format-specific designs:** Investigate safe versioned reuse of immutable decoded WAV and MIDI representations only after actual transition request counts are captured. Complexity/risk high: freshness, saves, cancellation, lifecycle, memory and separate unsaved documents must be preserved. Do not turn the existing in-flight MIDI request map into a global completed-document cache without explicit design and invalidation tests.
4. **MIDI scaling and playback:** Profile parse/index, staff layout, piano-roll, audio preparation and note-count/track/duration/density independently with realistic fixtures. Existing tab activation avoids reconstruction; first-load bottlenecks are not yet isolated. Complexity unknown; use virtualization and playback correctness tests. Avoid moving eager work without a demonstrated need.
5. **Toolbar and Layers:** Measure rebuild counts and durations across actual transitions before changing either. Repair the brittle toolbar assertion in its owning workstream if appropriate, then add behavioral coverage; verify provider ownership, inactive tabs, dirty state and dropdown refresh. Complexity low for test repair, unknown for performance changes; regression risk includes stale controls.

## Reproduction and validation

From repository root, with Chromium sandbox and loopback access available:

```sh
node scripts/test-wav-w4a-browser.mjs
node --import ./scripts/register-browser-test-imports.mjs --test \
  ApplicationSystem/public/PanelInstances/Common/Waveform/**/*.test.mjs \
  ApplicationSystem/public/PanelInstances/Common/Waveform/*.test.mjs \
  ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/SoundReplacement.test.mjs \
  ApplicationSystem/public/PanelInstances/ModuleMapLoader.test.mjs \
  ApplicationSystem/public/PanelInstances/Common/Layers/*.test.mjs \
  ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/*.test.mjs
node --import ./scripts/register-browser-test-imports.mjs --test \
  ApplicationSystem/public/utils/midiFileLoading.test.mjs \
  ApplicationSystem/public/panels/panelTabContextRegression.test.mjs \
  ApplicationSystem/public/panels/panelTabsLifecycle.test.mjs
node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/panels/toolbarConditions.test.mjs
```

The existing MIDI activation script hardcodes `--no-sandbox`. For this investigation a temporary copy was made with only that argument removed and its relative repository/server paths redirected to the current directory; no host protections were disabled:

```sh
python3 - <<'PY'
from pathlib import Path
s = Path('scripts/benchmark-midi-activation.mjs').read_text()
s = s.replace("path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..')", "process.cwd()")
s = s.replace("import('../ApplicationSystem/server.mjs')", "import('file://' + process.cwd() + '/ApplicationSystem/server.mjs')")
s = s.replace("'--no-sandbox',", "")
Path('/tmp/nv-perf-midi-activation.mjs').write_text(s)
PY
NV_MIDI_ACTIVATION_TRIALS=10 node /tmp/nv-perf-midi-activation.mjs
```

The first command passed 73 isolated WAV/CSV functional checks in each successful run. The broad Node command passed 30 test files, and the loader/lifecycle command passed 3. The toolbar source-pattern test failed as described above. These counts are test files in Node's runner, not individual assertions. No application code was changed. Browser media output, actual hardware, and comprehensive full-workspace transition behavior were not validated.

Suggested next implementation prompt: “First instrument the actual WAV and MIDI File Manager viewer/editor transitions, including fetch/decode/parse, first usable input, toolbar and Layers counts, and disposal. Run randomized cold and warm comparisons with ten cycles and realistic fixtures, then propose the smallest evidence-backed optimization while preserving independent documents and sandbox protections.”

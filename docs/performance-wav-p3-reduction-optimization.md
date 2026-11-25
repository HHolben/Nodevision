# P3: WAV waveform reduction optimization

## Executive summary

WAV previews now use their complete 512-bucket overview to establish calibrated whole-source extrema before creating layers. This removes one full-source, one-bucket extrema scan per channel while retaining the separate overview and visible-trace resolutions. For a five-million-frame stereo fixture, one comparable full-workspace run recorded viewer reductions falling from six to four and new-editor reductions from eight to six. This avoids two scans, or 10 million inspected sample values, in those observed initializations. A second after run confirmed the count pattern for the large fixture. Each observation is a single fresh browser process; it is not a statistically established latency improvement.

A viewport also refrains from scheduled drawing while its canvas has no usable width, and resets its sizing key when hidden so ResizeObserver can render it when shown again. The browser regression exercises hidden-to-visible rendering. Existing range/resolution-keyed trace caches remain intact; no lossy resampling, global document cache, playback change, or cross-panel source sharing was added.

## Method and baseline

The baseline was captured before application changes with `node scripts/p2-wav-workspace.mjs`, using the same disposable workspace, instrumentation, fixture order, viewport and API/callback boundary as the P2 report. Two post-change runs used the identical command. Environment: Linux x86-64 KVM, Intel i3-1315U (8 exposed CPUs), Node 24.21.0, Chromium 156.0.8078.47 headless, normal Chromium sandbox. Loopback required approved elevated execution. Fixtures: 16-bit PCM at 48 kHz, stereo, 100k/1m/5m frames. The benchmark selects the first file in the File Manager, then uses actual workspace APIs to open panels and activate tabs. Opening ends at waveform-ready status and two animation callbacks, not a physical display or verified interaction. Fresh processes still warm progressively in fixed fixture order. Instrumentation times synchronous exported reductions, not browser layout or independently verified sample-access counts; full-source sample totals below are calculated from observed channel count × full-range calls. The instrumented wrapper overhead was not calibrated. Mono/four-channel workspace before/after data was not collected; existing browser tests exercise those formats.

[Raw baseline and post-change records](performance-wav-p3-measurements.json) contain event timestamps, durations, long tasks, toolbar calls and ten tab activations per fixture. Unlike the P2 historical results, these are measurements made for P3.

### Workspace opening results

| Stereo frames | Viewer baseline, ms (n=1) | Viewer after, ms (n=2, range) | New editor baseline, ms (n=1) | New editor after, ms (n=2, range) |
| ---: | ---: | ---: | ---: | ---: |
| 100,000 | 431.9 | 399.2–407.8 | 601.0 | 633.2–651.9 |
| 1,000,000 | 264.0 | 260.7–282.6 | 532.1 | 478.1–499.0 |
| 5,000,000 | 530.8 | 482.5–502.0 | 804.1 | 759.3–773.0 |

The editor column is opening a newly constructed editor after its viewer. Single fixed-order baseline observations, two after observations, timer/frame quantization and toolbar variability prevent a general speedup claim; the 100k editor increased. Two observations are insufficient for meaningful p95. First graphical rendering and first successful interaction were not separately measured.

| Stereo frames / operation | Baseline reductions / sample values / total reduction ms | First after reductions / sample values / total reduction ms |
| --- | ---: | ---: |
| 100k viewer | 6 / 600,000 / 9.4 | 4 / 400,000 / 8.0 |
| 100k editor | 6 / 600,000 / 7.2 | 4 / 400,000 / 4.4 |
| 1m viewer | 6 / 6,000,000 / 45.4 | 4 / 4,000,000 / 32.7 |
| 1m editor | 8 / 8,000,000 / 78.1 | 4 / 4,000,000 / 31.4 |
| 5m viewer | 6 / 30,000,000 / 224.0 | 4 / 20,000,000 / 166.2 |
| 5m editor | 8 / 40,000,000 / 298.2 | 6 / 30,000,000 / 242.8 |

The 1m editor's extra two-call difference is associated with whether a second width was observed during this particular opening; the change guarantees elimination of the two initial extrema scans, not elimination of all width-dependent scans. Reduction durations are individual instrumented function elapsed times; do not add them to encompassing layer/viewport times. No full-range call was intentionally deferred beyond readiness to manufacture a faster opening.

### Retained activations

For 5m stereo, ten viewer-to-retained-editor activations had medians of 200.5 ms baseline and 203.8/200.2 ms after; reverse medians were 77.3 and 79.2/78.1 ms. No reduction was recorded during the measured retained-editor switches. This change therefore does not explain or fix the remaining activation time. P2 observed three toolbar updates on this path; investigating those updates remains separate work. Initial switch to the 100k viewer triggered two width-specific reductions in both baseline and after, illustrating that retained DOM does not guarantee an unchanged plotting width.

## Causes and implementation

Before this change, `WaveformLayers.create` called `validateTransform` for each default channel, whose `sourceExtrema` computed a full source reduction at one bucket. `Viewport.fitSource` and `fitVisible` subsequently obtained a separate 512-bucket overview for each channel; each contained all the information necessary for exact calibrated global extrema. Initial `renderViewport` independently reduced each visible source to the actual plotting width. In the large editor the measured sequence was two one-bucket extrema calls, two 512-bucket overview calls, two 1,068-bucket visible calls, then two 1,053-bucket calls after the plot width changed. The first pair was mathematically redundant; the visible resolutions have different bucket boundaries and cannot generally be interchanged. P2 and the P3 baseline identify the two widths, but do not prove every first width was provisional or that every resize scan was avoidable.

`WavPreview` now creates one bounded per-preview overview cache, computes complete overviews for decoded channels, records their extrema, and supplies that same cache to the viewport. A weak identity association in `Reduction.mjs` prevents a reduction from another source being registered as this source's summary. `rememberSourceExtrema` requires a complete contiguous range, matching bucket arrays, finite ordered minima/maxima and complete final coverage before deriving the extrema. Layer validation then reuses the existing channel-keyed weak extrema cache. Source replacement/disposal clears the owned overview cache and viewport cache; channel objects and weak-key records are collectible. A cache has at most eight overview entries; trace caches remain bounded at twelve entries. Sources beyond the overview bound can be recomputed after eviction, preserving correctness. Each 512-bucket overview stores four Float64 arrays, at most approximately 16 KiB per channel plus object overhead; the viewport already held these arrays previously, so the extra long-lived numerical payload for ordinary fixtures is approximately zero. Weak identity metadata has per-result overhead and is not a global decoded-source cache.

For valid linear calibration, extrema of every sample are the minimum and maximum across complete per-bucket calibrated extrema, including negative calibration. Existing layer transform code applies negative and zero gains, signal offsets and separate display offsets after calibration. The overview is never used to manufacture finer visible buckets, and a partial range cannot validate whole-source extrema. The source data, timestamps, calibration, provenance and WAV bytes are not modified.

The viewport's scheduler now skips drawing if no valid canvas width has been measured. A hidden or undersized canvas clears the size key; a subsequent ResizeObserver notification can size and redraw it. Existing size-key equality avoids repeated backing-buffer changes and reductions for unchanged dimensions; existing scheduler coalescing and range/width trace cache are unchanged. Device-pixel-ratio changes are detected when resize runs; no independent DPR-change event was added. Actual responsive dock resizing can legitimately require a new width-specific exact reduction. Cache hit/miss counts, resize-observer call counts, dedicated canvas initialization/draw timings and per-stage memory allocations were not instrumented, so no stronger claims are made about those costs.

## Correctness and integration

`WaveformSummary.test.mjs` compares complete summaries against direct one-bucket reductions for negative calibration, negative/zero/positive amplitude transforms, constants, single samples, large amplitudes, and final-sample transients. It rejects partial, malformed and foreign-source summaries and checks cache identity, range, width, eviction and clearing. Existing tests cover scientific calibrated coordinates, independently timed channels, selection, shared-source multitrace, transformed extrema, high-zoom samples, source assignment and layers. The browser suite additionally verifies an initially hidden WAV panel paints after becoming visible and that an unchanged resize preserves its canvas; it continues to exercise playback controls (muted; audible output not tested), source replacement, layers, transforms and scientific CSV.

- Node waveform, WAV, CSV, viewport, layers, MIDI, shared Layers, ModuleMapLoader and lifecycle command below: **33 test files passed**.
- `node scripts/test-wav-w4a-browser.mjs`: **75 browser checks passed**, Chromium sandbox enabled.
- `toolbarConditions.test.mjs` still fails on the pre-existing formatting-sensitive regular expression for an existing guard call. No toolbar code was modified.
- The five-million-frame baseline viewer included Long Task entries of 182, 57, 64, 197 and 79 ms; first after had 189, 60, 66, 125 and 98 ms. These are broad observer intervals, may include unrelated operations, and cannot be attributed or added to the reduction timings without a trace.

```sh
node scripts/p2-wav-workspace.mjs
node scripts/test-wav-w4a-browser.mjs
node --import ./scripts/register-browser-test-imports.mjs --test \
  ApplicationSystem/public/PanelInstances/Common/Waveform/**/*.test.mjs \
  ApplicationSystem/public/PanelInstances/Common/Waveform/*.test.mjs \
  ApplicationSystem/public/PanelInstances/Common/Layers/*.test.mjs \
  ApplicationSystem/public/PanelInstances/ModuleMapLoader.test.mjs \
  ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/*.test.mjs \
  ApplicationSystem/public/utils/midiFileLoading.test.mjs \
  ApplicationSystem/public/panels/panelTabContextRegression.test.mjs \
  ApplicationSystem/public/panels/panelTabsLifecycle.test.mjs
node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/panels/toolbarConditions.test.mjs
```

## Files, standards and next phase

Application files changed: `Reduction.mjs`, `Layers/WaveformTransform.mjs`, `Wav/WavPreview.mjs` and `Viewport/Viewport.mjs`. Added `Layers/WaveformSummary.test.mjs`, and extended `scripts/wav-w4a-browser-case.mjs`. This report and the measurement JSON were added. The changed application files have 29, 50, 44 and 42 nonblank, noncomment lines respectively, below 200. No external runtime dependency was introduced. `git diff --check` passed; the original unrelated dirty worktree remains present. No commit was made.

Remaining costs include distinct-resolution overview and visible trace scans, actual width changes, decoding in independently owned viewer/editor previews, and shared toolbar updates during activation. P4 should first trace the measured WAV toolbar activation cost and complete actual user-action/Layers-open measurements; parallel design work may evaluate versioned immutable WAV/MIDI source reuse, but the present data does not isolate its benefit sufficiently to prioritize implementing a shared cache ahead of those measurements. Any source reuse must preserve independent mutable edits, freshness, bounded memory and disposal. P4 has not been started.

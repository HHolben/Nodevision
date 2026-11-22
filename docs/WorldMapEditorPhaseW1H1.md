# Phase W1-H.1 — Representation switching and lifecycle investigation

## Incident and confirmed cause

The W1-H failure was real browser/native unresponsiveness, but its last console marker misidentified the blocking operation. The sequence reached `smooth ground switch`, awaited a completed style transaction, and immediately attempted Save without another marker. Leaving the read-only Viewer had correctly selected Survival mode. The test then opened its next document without invoking Virtual World Editing, so that document also ran in Survival. Save synchronously displayed **“World saving is only available in Creative mode.”** An unattended JavaScript modal blocked normal script/DevTools evaluation. It was not a terrain promise, Surface Nets loop or demonstrated GPU-driver deadlock.

Evidence was collected before correcting the workflow:

- Optional test-server instrumentation logged both polygonal and smooth transactions reaching `publish-end`.
- `scripts/w1h1-repro.mjs` logged `playerMode: survival`, global `Virtual World Viewing`, `style: smooth-natural` and `pending: false` immediately before Save.
- Chrome's `Page.javascriptDialogOpening` reported an `alert` with that exact message. See `W1H1/dialog/dialog.json` and the reproduction log.
- External Node sampling retained the browser/renderer process tree, CPU ticks, RSS and scheduler state while renderer evaluation was blocked. Low CPU and stable RSS did not establish the cause alone; the dialog event and completed transaction records do.

The original transitions rebuilt zero resident chunks, an additional coverage gap. The corrected integration test waits for resident geometry and queue completion before switching; successful runs switch actual loaded chunks through the existing authoring bridge.

The correction invokes the **existing Virtual World Editing toolbar action** after closing Viewer, then verifies Creative mode. Production permission checks, the Save warning, terrain generation and normal smoothing are preserved. No production retry, forced restart, cache clear or terrain transition controller was needed to resolve this incident. The existing Editor action already performs the required state transition.

## Implementation and ownership

Smooth-natural is a ground-normal style, rebuilt atomically through the existing polygonal Surface Nets pipeline. It is not a separate world renderer. `GroundAppearance.mjs` selects the build style; `ChunkRepresentation.mjs` owns cooperative replacement and revision cancellation; `CachedChunkBuilder.mjs` uses representation/style cache keys and cache revision stamps. Old display meshes remain until successful preparation. Geometry belongs to chunk entries; palette materials remain shared across replacement meshes. Runtime disposal invalidates transitions, cancels progressive generation, releases the manager/cache/vegetation/LOD and finally the palette. Failed or superseded preparation releases its unpublished entries.

No production representation or ownership mechanism was changed speculatively. Additional real-generator tests exercise repeated switching, no-op requests, dirty/pending work, cancellation on edit/disposal, a second independent runtime, authoritative occupancy/collision and geometry release. Existing normal-boundary, path/construction, hybrid/infinite, permissions and history suites remain part of verification.

The production additions are opt-in diagnostics in `WorldMap/Panel.mjs` and bounded counters in `WorldMap/Tiles.mjs`. They expose source/readiness/composed-query, raster/contour, cache lookup/compositing and total tile time, maximum job/slice time, and document-owned marker/listener/tile-scheduler state. Detailed phase clocks are enabled only with `context.worldMapDiagnosticsEnabled = true`; transient diagnostics are never saved to HTML. No new scheduler, worker, geometry or map cache was added.

## Reproduction and test tooling

`node scripts/test-w1h1.mjs workflow` repeats the complete actual-document workflow twice in one browser. It loads geographic HTML, edits through Edit World Map, saves/closes/reopens in Viewer, leaves Viewer using the actual Editor action, opens edited procedural HTML, waits for real geometry, switches through the authoring bridge to polygonal then smooth-natural, continues simulation, moves the camera, edits again, waits for streaming, checks collision, saves/reopens, and verifies the style and new edit. It checks exactly one live render loop and releases chunks, pending generation, cache and map work at closure. The temporary source fixture is reset between repeated trials so the next edit is independent.

The existing `node scripts/test-w1h.mjs browser` entry runs the corrected complete sequence once. Its modal diagnostic now fails promptly and records an unexpected dialog, rather than silently waiting for a renderer timeout. This is test failure handling, not an application workaround. `W1H_DIAGNOSTICS=1` selects the external process/stage diagnostic runner; records are bounded. Optional `W1H1_TRACE=1` enables a short Chrome trace. Initial broad traces were summarized and removed rather than retaining hundreds of megabytes of raw events.

Native validation uses the existing authenticated isolated Electron fixture and temporary account. The test editor occupies a visible fixed panel within the actual application window. Original settings and account credentials are not used. The wrapper owns the Electron process group and terminates only that group on its deadline. Native and browser workflow runs are performed separately; software rendering and host contention make concurrent performance comparisons unsuitable.

## Queue settling and measurement

The initial 45-second integration deadline was insufficient for some software-native queue runs. A stronger browser check also exceeded 120 seconds; the normal geometry-observation window is now 240 seconds. Native observation permits up to 600 seconds per drain and a 1,500-second owned-process ceiling, with bounded progress and external diagnostics. These are test observation ceilings, not a production fix or an elapsed-time performance target. Stronger checks retained failures and added frame count, pending cell, queue length, generated chunks and cumulative generation/meshing CPU. The diagnostic deadline was increased to observe actual progression, not to suppress regeneration. Every accepted run still requires a drained queue; measured completion time is reported separately. No production budget or scheduling delay was changed.

The dedicated settling benchmark fixes seed, origin, camera, source, representation, vegetation, simulation and panel state. It requires ten consecutive idle frames, uses 60 warm-up plus 240 measured animation frames at each settled stage, records mean/p95/worst frame, update/render submission CPU, terrain generation/meshing CPU, draw/triangle/resource counts and queue history. It covers one stroke, ten strokes, strokes while moving, a style switch after invalidation, and closure with outstanding work. The preserved pre-investigation W1-H modules are in `W1H1/BeforeSources.tar.gz` for matched before/after serving. This comparison is against W1-H, distinct from the older W1 archive.

The software-native run reached polygonal start at 42.03 s, completed polygonal at 44.89 s, completed smooth-natural at 48.87 s and finished the subsequent edit queue at 101.80 s. It reopened the saved procedural document at 102.23 s. This demonstrates eventual completion; it also shows that native software rendering can make deferred streaming slow. Queue progress was retained throughout. It is not a hardware timing claim.

The original supplementary large-world frame increase was 15.75 ms/frame, while its recorded cumulative generation/meshing CPU differed by approximately 208 ms over the entire case. That evidence alone cannot attribute the full frame difference to deferred terrain generation. Infinite-world endpoints still had 3–4 chunks queued, and old render-submission CPU was not recorded. The new benchmark separates those costs; no historical cause is asserted from correlation alone.

The matched results below separate frame cost from generation settling. Final test status and preservation hashes are indexed in `W1H1/Validation.json`.

## Commands

```sh
npm run test:metaworld
node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/MetaWorld/TerrainRepresentation/TransitionLifecycle.test.mjs
node scripts/test-w1h1.mjs workflow
node scripts/test-w1h1.mjs matrix
node scripts/test-w1h1.mjs tiles
W1H1_TILE_TRACE=1 W1H_TRIAL=3 node scripts/test-w1h1.mjs tiles
node scripts/test-w1h1.mjs settling
node scripts/test-w1h1.mjs stress
node scripts/test-w1h1.mjs performance
W1H_NATIVE_SOFTWARE=1 node scripts/test-w1h1.mjs native
mkdir -p /tmp/w1h1-before
tar -xzf docs/W1H1/BeforeSources.tar.gz -C /tmp/w1h1-before
W1H_BASELINE_ROOT=/tmp/w1h1-before node scripts/test-w1h1.mjs settling
```

Hardware GPU performance and physical stylus behavior require a supported physical environment. Software WebGL results are reported separately and cannot certify native hardware performance. Original W1-H outlier measurements remain historical evidence; phase timings use wall clocks, which can include garbage collection and operating-system pauses. A slow interval alone cannot identify GC or a GPU wait.


## Matched all-queue performance results

`W1H1/Before-allqueues-1.json` and `After-allqueues-1.json` compare the archived W1-H production modules with the W1-H.1 diagnostic checkpoint. Both use seed 42, terrain origin `[0,0,0]`, camera `[16,20,16]`, polygonal terrain, no vegetation/wildlife, map open, the same edit sequence, 60 warm-up frames and 240 measured frames. Ten consecutive idle frames are required across detailed chunks, coarse LOD, vegetation and map tiles. The frame samples have zero detailed generation/meshing CPU, and all three terrain queues are zero at measurement endpoints. Geometry/draw counts match between versions. “Drained” refers to the existing budgeted selected regions, not an unbounded infinite extent.

This is one matched pair, not a statistically significant FPS comparison. The code changes do not alter terrain geometry or rendering algorithms. Detailed tile profiling/trace marks are disabled during this comparison. Timed checkpoints precede the addition of the opt-in trace marks, which remain disabled in normal use. `W1H1/Comparison.json` indexes the raw figures and limitations.

| World/state | W1-H mean / p95 / worst frame | W1-H.1 mean / p95 / worst frame |
| --- | ---: | ---: |
| large-map initial | 52.22 / 56.40 / 74.40 ms | 50.90 / 56.00 / 58.40 ms |
| large-map after ten strokes | 53.09 / 58.30 / 69.60 ms | 52.53 / 58.00 / 95.10 ms |
| infinite-map initial | 55.46 / 60.80 / 101.90 ms | 57.85 / 68.10 / 83.80 ms |
| infinite-map after ten strokes | 56.55 / 62.80 / 107.70 ms | 61.68 / 81.00 / 115.10 ms |

| Metric after ten strokes | Large W1-H → W1-H.1 | Infinite W1-H → W1-H.1 |
| --- | ---: | ---: |
| Mean synchronous brush | 1.90 → 1.10 ms | 1.10 → 0.78 ms |
| Time to drain after final stroke | 33.50 → 31.81 s | 34.94 → 39.72 s |
| Generation CPU during settling | 547.50 → 493.40 ms | 589.80 → 603.40 ms |
| Meshing CPU during settling | 1252.10 → 1231.00 ms | 1223.50 → 1325.80 ms |
| Detailed / coarse / vegetation queues at measured endpoint | 0 / 0 / 0 → 0 / 0 / 0 | 0 / 0 / 0 → 0 / 0 / 0 |

| Initial steady metric | Large W1-H → W1-H.1 | Infinite W1-H → W1-H.1 |
| --- | ---: | ---: |
| Update CPU mean | 6.45 → 6.34 ms | 6.79 → 7.03 ms |
| Render-submission CPU mean | 0.82 → 0.82 ms | 0.95 → 1.05 ms |
| Last valid GPU query (SwiftShader) | 37.24 → 36.85 ms | 41.91 → 50.60 ms |
| Draw calls / triangles | 55 / 102,484 → 55 / 102,484 | 57 / 110,676 → 57 / 110,676 |

The supported GPU timer reports **software-renderer execution**, not physical GPU speed; elapsed values above are the last completed query, not averages. In these samples software execution is much larger than render submission and update CPU. The large-world mean changed slightly downward; infinite-world mean/p95 were worse. No rendering-speed improvement, absence of all possible regressions, or hardware conclusion is established from this pair. There is no measured basis for changing terrain geometry, materials or LOD algorithms in this incident fix.

The earlier four-case diagnostic records panel-open/closed, one/ten/moving strokes and dirty style changes in `Before-settling-1.json`. Its first current-code counterpart exceeded the ten-minute fixture deadline and is retained as a failed run (`After-settling-1.json`); it is not counted as a pass. The all-queue comparison above completed on both variants and has stronger settling criteria. Expensive software rendering and deferred frame budgets must be considered when sizing intentionally long benchmark fixtures. A fast brush is not a claim of fast total regeneration.

Map-pan figures from the same matched pair are separated into synchronous dispatch and progressive completion:

| World | W1-H dispatch / completion mean | W1-H.1 dispatch / completion mean |
| --- | ---: | ---: |
| large-map | 0.87 / 175.33 ms | 0.90 / 227.50 ms |
| infinite-map | 0.43 / 187.17 ms | 1.07 / 242.93 ms |

Both variants close with an actual pending chunk job and a nonempty queue; manager chunks, pending work and mesh cache are released. Matrix cases consistently retain four rendered geometries in comparable small procedural states, with expected extra geometry for vegetation/infinite LOD. Counts differ across content; no zero-physical-memory claim is made. Actual geometry-disposal events are checked in the focused runtime tests.

## Long tile investigation

Three fresh-browser profile trials build 548 tiles per style, standard and smooth-natural: 3,288 tiles and 266,328 lattice samples total. The profiled world has real sparse elevation composition, and panning stays within a large supported source. The tests include repeated pan/zoom, contours, cache reuse/eviction and document closure with pending tiles. The cache stays at its 192-tile bound and disposal reports zero marker timers, layer listeners, pending/scheduled tile work and cached tiles.

| Trial | Standard worst job / slice | Smooth worst job / slice |
| --- | ---: | ---: |
| 1 | 6.50 / 6.70 ms | 5.70 / 5.70 ms |
| 2 | 41.40 / 41.40 ms | 11.40 / 12.20 ms |
| 3 (traced) | 51.10 / 51.40 ms | 16.50 / 16.70 ms |

Trial 1's worst standard tile spent about 5.4 ms in contour generation within a 6.5 ms tile. Trial 2 recorded a 41.4 ms composition interval and a separate 9.3 ms readiness interval; the latter wraps a trivial procedural readiness check. Phase clocks measure wall time, so these values alone cannot attribute CPU work.

The bounded trace in trial 3 paired 1,096 tile start/end markers with GC events. Tile `w1h1.tile.standard.478` lasted 51.146 ms and overlapped a **40.226 ms MajorGC** on the same renderer thread. Nested collector events describe the same pause and must not be summed. See `W1H1/TileTraceSummary.json`; the original trace SHA/size are retained, while the 9.8 MiB raw trace was removed after summarization. Most of this reproduced outlier is demonstrably collector time, not 51 ms of elevation sampling. The global collector can pause any indivisible scheduler step. The historical 69.8 ms interval was not traced and its exact cause remains unknown. It is not defensible to assert that every long tile interval has the same cause.

Normal pan dispatch remains short in these profiles; raw reports retain every pan's dispatch and completion, source/readiness/composition/raster/contour totals, lookup/compositing CPU and worst-job breakdown. Profiling and trace overhead are included. There are no paths, construction objects or session opinions in this performance fixture; their final-composition correctness remains covered by the existing integration/unit suites. No cache/scheduler redesign or speculative sampling optimization was introduced. The 3 ms scheduling target remains soft, and GC prevents a hard worst-case guarantee.

## Final validation and incident disposition

The complete browser workflow passed twice in one browser, **78 assertions per trial**, including real resident geometry, post-switch undo/redo, a current rendered chunk at the edited column, collision consistency and ordinary save/reopen. The same corrected 78-assertion workflow also passed against the archived pre-investigation W1-H production modules (`Before-browser-1.json`). This A/B result supports the missing Editor action as the incident cause; it does not establish that every possible terrain operation is free of defects.

The complete MetaWorld suite passed **74 test files**, and the GameView dependency suite passed **11 test files**, with zero failures. The integration matrix passed **11 cases / 28 transitions**. Three tile-profile trials passed. Detailed unit counts refer to Node's reported file-level tests; assertions inside those files are additional. `W1H1/UnitResults.json` retains commands and summaries.

Native results must be read separately. The earlier 74-assertion software-Electron workflow passed (`After-native-0.json`). A strengthened 78-assertion run exceeded its 240-second initial-geometry settling deadline before either representation request (`After-native-final.json`, `FinalNative.log`). That is not the original post-transition Save modal. Its partial queue progress remains failed evidence, not an accepted completion. The observed repeat **passed all 78 assertions** within the same 240-second per-drain ceiling (`After-native-observed.json`, `ObservedNative.log`). Polygonal preparation completed at 143.70 s, smooth-natural at 149.21 s, the subsequent edit queue at 388.38 s and reopening at 390.02 s. The latter regeneration took about 239 s. This functional run overlapped gameplay compatibility fixtures and is not a controlled benchmark. Its independent main-process observations (`ObservedNativeProcessSamples.json`) show a visible window and advancing renderer CPU counters; focus was later lost. A bounded process snapshot confirms the owned SwiftShader GPU process was actively using CPU. These facts support ongoing software rendering rather than a repeat of the original modal; they do not prove the cause of the preceding failed run. Native test failures now explicitly exit Electron with status 1. The subsequent isolated repeat also passed all 78 assertions (`After-native-isolated.json`, `IsolatedNative.log`): polygonal completed at 71.13 s, smooth-natural at 75.53 s, post-edit settling at 206.79 s and reopen at 207.56 s. Its post-edit regeneration took about 131 s; the longer native observation ceiling was not reached. Both runs used actual Electron 42.2.0 and ANGLE Vulkan SwiftShader, not physical GPU acceleration. The different wall times are functional observations under different host contention, not a matched before/after optimization benchmark.

`W1H1/Preservation.json` verifies the original SHA-256 hashes of `Notebook/test.html`, both source DEMs, the canonical Brown Hare document, GLB, OBJ, MTL, texture and license notice. All match the pre-investigation baseline. No source assets, user credentials or real user settings were replaced. This phase does not implement polygonal tree geometry.

Hardware WebGL and physical stylus input remain unverified on this virtual QXL/software-WebGL host. The historical untraced 69.8 ms tile cause remains uncertain. The reproduced major-GC tile pause is confirmed separately. The matched software-renderer pair does not establish an FPS improvement; infinite-world frame times remain a performance concern. The primary complete workflow has therefore passed in both browser and actual software Electron. Failed deadline runs remain recorded; neither the functional passes nor an extended observation window establish a rendering-speed improvement.

| Final functional gate | Result |
| --- | --- |
| Full browser geographic Editor → Viewer → procedural Editor → polygonal → smooth-natural → edit/save/reopen | Passed twice, 78 assertions each |
| Same corrected workflow, archived W1-H production modules | Passed, 78 assertions |
| Actual software Electron, current strengthened workflow | Passed twice, 78 assertions each; earlier deadline failure retained |
| Representation integration matrix | 11 cases, 28 transitions passed |
| MetaWorld / GameView dependency suites | 74 / 11 test files passed, zero failures |
| C1 / C2 / C3 / C3.1 / sword and concealment / bow / target / teleporter | All eight production compatibility fixtures passed |
| Tile profiling / cancellation / bounded cache | All three trials passed |

The native final creature-document probe closes immediately after verifying World Map permissions. One asynchronous Brown Hare fetch warns during application shutdown in the isolated log; the complete creature loading, reuse, damage, persistence and cleanup behavior is separately exercised by the passing C1/C2/C3/C3.1 fixtures. No native hardware or physical input result is inferred from those automated tests.

## Final legacy stress regression

The required unchanged live-editing stress fixture passed (`W1H1/After-stress-final.json`). Its ten live commits with 50 simulated hares averaged **3.15 ms**, p95 **3.90 ms**. This is still short synchronous input work, but is not a repeat of the earlier 2.04 ms mean under identical host conditions. The archived all-queue pair above is the matched H1 comparison; the older W1 23.18 ms → W1-H 2.04 ms improvement remains historical evidence.

| Stress stage | Mean / p95 frame | Draw calls / triangles | Detailed queue at sampling endpoint |
| --- | ---: | ---: | ---: |
| Source terrain, vegetation | 48.21 / 62.50 ms | 13 / 23,214 | 23 |
| Forest polygon and regeneration | 45.90 / 64.30 ms | 9 / 13,568 | 90 |
| River across tile boundaries | 43.17 / 52.10 ms | 12 / 13,868 | 90 |
| 50 hares and four wildlife rules | 191.18 / 259.20 ms | 73 / 57,036 | 86 |
| 50 hares after ten live strokes | 175.49 / 211.90 ms | 76 / 57,456 | 90 |

This legacy stress sampler intentionally does not wait for streaming to finish. Its last 90 jobs are outstanding work, not evidence of successful draining and not by themselves proof of permanent starvation. The dedicated stable/moving settling tests address completion separately. The 50-hare stage also has substantial main-thread simulation cost: 12,000 synchronous `tick` calls averaged 1.82 ms each, approximately 91 ms for the 50 instrumented calls in a frame. That per-call wall-clock mean includes possible GC/preemption and is not a complete frame CPU profile. This workload must not be described as purely GPU-bound. It is separate from the no-wildlife matched terrain comparison. Closing the stress document released all mob model leases and live entries (58 releases); existing terrain/cache disposal checks remain separate.

## Required five-world regression fixture

The unchanged five-world fixture also passed (`W1H1/After-performance-final.json`). It samples after a fixed warm-up rather than waiting for all streaming/LOD work to drain, so it is a regression workload, not the settled-state comparison above. Final samples still have 3 / 1 / 5 / 0 / 6 detailed jobs queued for small / large / infinite / geographic / smooth respectively. Its later large/infinite frame means are worse than the historical runs; those observations are retained, and the fresh serial archive/current control below checks whether the slower timings also occur with the archived code.

| World | Mean / p95 frame | Mean brush commit | Mean pan dispatch / completion | Save serialization |
| --- | ---: | ---: | ---: | ---: |
| Small voxel | 52.44 / 62.80 ms | 1.46 ms | 0.38 / 0.38 ms | 4.80 ms |
| Large polygonal | 90.24 / 108.60 ms | 0.88 ms | 0.94 / 24.36 ms | 0.80 ms |
| Infinite polygonal | 87.97 / 107.90 ms | 0.62 ms | 0.44 / 0.44 ms | 0.80 ms |
| Geographic voxel | 29.16 / 41.10 ms | 4.96 ms | 0.46 / 0.46 ms | 4.90 ms |
| Smooth polygonal | 59.35 / 84.60 ms | 0.98 ms | 0.58 / 0.58 ms | 0.70 ms |

Pan completion equals dispatch where the requested viewport tiles were already cached. It does not mean uncached terrain sampling is instantaneous. The maximum individual tile job in this fixture was 6.20 ms; the more intensive traced tile trials above retain their larger outliers.


## Full settling matrix deadline evidence

The later four-case run also exceeded its fixed **20-minute fixture ceiling**, at 36 / 62 prepared chunks in the final infinite-map style change (`After-settling-final.json`, `Final-settling.log`). It remains a failed full run. The first three cases completed their style changes, post-switch settling and pending-work closure assertions; the next case's start follows those assertions. All four cases logged successful initial, one-stroke, ten-stroke and moving-stroke drains before the timeout. Their logged durations are below; rounded console milliseconds do not supply the missing final per-case frame/resource reports.

| Case | Archived W1-H initial / one / ten / moving drain | Current initial / one / ten / moving drain |
| --- | ---: | ---: |
| large-closed | 9.15 / 13.31 / 16.42 / 14.95 s | 23.45 / 31.71 / 32.10 / 33.29 s |
| large-map | 10.10 / 13.97 / 18.46 / 17.11 s | 31.98 / 45.77 / 45.93 / 51.34 s |
| infinite-closed | 11.66 / 18.63 / 18.97 / 27.83 s | 28.23 / 46.12 / 45.49 / 45.85 s |
| infinite-map | 12.10 / 19.42 / 25.55 / 22.32 s | 31.78 / 47.27 / 48.67 / 48.77 s |

These are the same specified workloads, but widely separated software-VM observations, not evidence that H1 caused their wall-time differences. Only the two World Map diagnostic modules differ in the archive comparison; neither is instantiated in the panel-closed cases. The fully settled matched pair remains the primary quantified frame/CPU comparison. The full 20-minute failure does not replace its successful queue evidence, and its incomplete final style change cannot be counted as a pass.

The harness now supports `W1H1_CASE_FILTER=large-closed|large-map|infinite-closed|infinite-map`, validates the requested name and case count, and writes explicitly incomplete (`passed: false, partial: true`) per-case results before starting the next case. That persistence was added after this full run had loaded its module; it does not recover missing samples from the timed-out run. Independent unfinished-case results are reported separately rather than relabeling this run.


## Fresh serial archive/current control

Both five-world controls passed after the long matrix (`Before-performance-control.json`, `After-performance-control.json`). Actual CSS and render buffers are **800 × 600, DPR 1** in every case. The shared trusted-input helper applies a DPR-1 emulation override; Chromium's command-line scale flag alone does not describe the actual render target. The same CDP polling/input helper overhead is included on both variants. Added report fields only read counts after measurement.

| World | Archived W1-H mean / p95 | Current mean / p95 | Endpoint draw calls / triangles, before → after |
| --- | ---: | ---: | ---: |
| small | 56.45 / 77.60 ms | 51.50 / 61.80 ms | 13 / 22,610 → 13 / 22,610 |
| large | 87.26 / 99.30 ms | 86.45 / 99.50 ms | 20 / 18,926 → 21 / 19,566 |
| infinite | 89.91 / 110.80 ms | 88.87 / 101.40 ms | 22 / 30,712 → 21 / 30,072 |
| geographic | 27.86 / 35.10 ms | 28.15 / 34.10 ms | 5 / 7,982 → 5 / 7,982 |
| smooth | 58.45 / 70.30 ms | 57.86 / 69.00 ms | 13 / 22,674 → 13 / 22,674 |

The slower large/infinite timing regime reproduces with the archive, and this pair shows similar frame times on both variants. It does not establish a rendering-speed improvement or statistical equivalence. Progressive generation is unfinished: large/infinite endpoints differ by one draw / 640 triangles, and infinite queued work is 5 → 6. The earlier all-queue pair, with identical settled geometry and zero sampled generation CPU, is the stronger controlled comparison. Current geographic brush commits in this control averaged 4.94 ms versus 3.44 ms archived; the report does not claim every input timing improved. No new eager meshing or production scheduling change was introduced.

## Independent completion of the unfinished case

`W1H1_CASE_FILTER=infinite-map W1H_TRIAL=infinite-map node scripts/test-w1h1.mjs settling` passed (`After-settling-infinite-map.json`, `Residual-infinite-map.log`, `ResidualCases.json`). It exercises the complete final case on a fresh browser, including all three edit stages, measured frames, map pans, the dirty style change and pending-work closure. It does **not** relabel either timed-out full matrix as successful. Earlier cases in the full run had already completed; they were not rerun.

| Independent infinite-map metric | Result |
| --- | ---: |
| Initial / one / ten / moving queue drain | 25.97 / 41.50 / 41.72 / 39.17 s |
| One / ten / moving synchronous commit mean | 5.00 / 1.06 / 1.93 ms |
| Initial mean / p95 / worst frame | 59.33 / 64.70 / 190.90 ms |
| After-ten mean / p95 / worst frame | 59.87 / 65.90 / 171.60 ms |
| After-moving mean / p95 / worst frame | 55.22 / 60.00 / 64.10 ms |
| Initial update / submission CPU mean | 6.97 / 1.01 ms |
| Initial calls / triangles / geometries | 57 / 110,676 / 59 |
| Dirty smooth-natural preparation / subsequent drain | 65.80 / 7.23 s |
| Queue at closure / in-flight work | 28 / yes |
| Required manager, cache and tile release assertions | Passed |

The initial and all measured detailed-terrain queues are zero, and sampled generation/meshing CPU is zero. This broad probe does not explicitly gate every coarse/vegetation queue; the separate all-queue comparison does. The independent case has a fresh process/heap rather than the preceding three cases, so its timing is additional completion evidence, not a matched replacement for the archived four-case result.

## Final disposition and remaining work

The original incident is diagnosed and corrected in the test's normal Editor/Viewer sequence. Complete browser and actual software-Electron workflows pass twice each, with real terrain transitions and subsequent editing, collision, undo/redo, save/reopen and cleanup. All required unit, gameplay compatibility, legacy stress and five-world performance fixtures pass. The four broad case workloads have completion evidence across the long run and the independent unfinished-case run; **neither full timed-out matrix is a pass**. `W1H1/Validation.json` indexes these distinctions and the final source hashes.

No general rendering-speed improvement is established. Software-renderer execution remains costly in the no-wildlife terrain comparison, and synchronous mob simulation is an additional bottleneck in the 50-hare stress workload. Its final outstanding queue was not observed all the way to completion. The historical 69.8 ms tile cause and the earlier native initial-geometry deadline failure remain unproven; subsequent passes do not rule out every intermittent native issue. The reproduced 51.146 ms tile/40.226 ms GC overlap is separate confirmed evidence. Hardware GPU and physical stylus validation remain unavailable here.

No production terrain transition, geometry, resource-serving or scheduling workaround was introduced. The only production delta against the archived H1 baseline is bounded/opt-in World Map diagnostics (`W1H1/ProductionChanges.json`). Existing W1-H responsiveness is retained, protected asset hashes match, and this phase adds no polygonal tree geometry. The report claims functional incident resolution and the measured investigation, not unconditional rendering-performance acceptance.

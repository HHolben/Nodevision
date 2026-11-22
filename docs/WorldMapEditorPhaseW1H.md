# Phase W1-H — World Map stabilization and acceptance

**Historical W1-H status, superseded by [W1-H.1 investigation](WorldMapEditorPhaseW1H1.md).** W1-H.1 confirmed that the apparent representation hang was a blocking Save alert after the test failed to re-enter Editor mode following Viewer. Both terrain transactions had completed. The corrected workflow uses the existing Editor action, waits for actual resident geometry, and validates post-switch editing and save/reopen. The complete strengthened workflow now passes twice in browser and twice in actual software-WebGL Electron, 78 assertions per run. Rendering-speed improvement is not established; see the H1 report and `W1H1/Validation.json` for failed deadlines, controlled measurements and remaining limits. The original findings below are retained as historical evidence.

**Status recorded at W1-H:** The combined geographic Editor → Viewer → procedural Editor workflow stalls during the final switch to smooth-natural ground in both browser and software-WebGL Electron runs. The cause is unresolved; separate core and procedural scenarios pass. The changes and measured responsiveness improvements below do not establish full production acceptance.

## Scope and baseline

W1-H extends the existing HTML `worldMap` operations, streamed terrain generator, native floating-panel shell and wildlife scheduler. It does not replace terrain, rendering, resource serving, world persistence or creature runtimes. No polygonal tree geometry is introduced.

Before application changes, the original W1 passed 15 focused map cases, 72 MetaWorld test files, 11 GameView test files and its real GameView browser scenario. The original five-world benchmark ran again; the raw checkpoints are `WorldMapW1HBeforePerformance.json` and `WorldMapW1HBeforeBrowser.json`. `WorldMapW1HBaseline.json` records protected assets and DEM identities. The pre-change changed-module snapshot is retained as `WorldMapW1HBaselineSources.tar.gz` and extracted under `/tmp/nodevision-w1h-baseline/source`; the controlled comparison serves that snapshot ahead of current static modules and verifies available baseline source hashes against the measured checkpoint.

Original acceptance gaps included hybrid fallback rejection; synchronous full-map sampling and eager chunk rebuilding during commits; banded contours; stale markers; single-biome wildlife controls; custom IDs shadowing built-ins; approximate water probes; session population loss; failed model slots; and no safe relocation after terrain edits. The original stress fixture also contained two invalid assumptions: the centred terrain origin put the test animals outside the terrain, and tick calls did not prove simulation within the player's 3D simulation radius.

## Terrain source and composition

`ProceduralVoxelWorld/SourceValidity.mjs` adapts the existing source policy once, before World Map composition. Raw map data remains unchanged. Both map previews and generated occupancy consume the resulting sampler. It distinguishes procedural, map, geographic, hybrid fallback, NoData, unsupported finite extent and temporarily unloaded samples.

Explicit `terrainMap.outside: procedural` permits fallback only after source metadata is known and the existing base generator supports that location. A pending map sample stays pending; pure geographic NoData stays uneditable. Finite extents remain enforced, and infinite procedural sources retain negative coordinates. Brushes crossing a source boundary apply only at valid cells. Green/red footprint probes use this same source validity. Commit feedback reports the number of rejected footprint probes, not a falsely exact clipped-area percentage.

Composition remains source → World Map elevation/biome/water → path grading/excavation → construction composition → session voxel opinions. Analytic occupancy and support update at commit. Invalidated detailed meshes are excluded from polygonal collision until replacement meshes arrive; distant LOD is never authoritative collision. Map height reads include construction/session/excavation support when applicable, and water display checks actual liquid occupancy rather than a stale nominal surface alone.

The existing normal/feature halos and bounded chunk/LOD/vegetation invalidation remain. W1-H removes the duplicate mesh-cache invalidation and the eager `runtime.update(lastPosition)` from the commit path. The existing GameView render loop performs bounded streaming work on its next update. This removes remeshing from the input event without deferring authoritative queries. History delta comparison is linear in record count rather than repeated index scans; identical updates do not create empty history entries.

## Incremental map and contours

`WorldMap/Tiles.mjs` caches at most 192 tiles. Each tile covers 64 canvas pixels and uses a 9×9 shared elevation lattice. Work runs on the main thread in nominal 3 ms slices; one indivisible tile may exceed that budget. No worker receives live Three.js objects. View changes replace stale pending work, while completed geographically anchored tiles are reused. Dirty world-map bounds invalidate intersecting tiles; source revision checks use the existing regional revision mechanism. Missing current tiles display a placeholder rather than an obsolete surface.

The fixed 640×480 backing canvas keeps memory and workload independent of panel dimensions. Pointer coordinates use its current CSS rectangle; focus uses `preventScroll` to prevent brush drift after docking/resizing. Marker-only redraws run at 5 Hz and reuse terrain tiles. Closing the panel cancels tile scheduling and the marker timer.

`WorldMap/Contours.mjs` generates marching-square contour segments from the same tile elevations. Interval is configurable; every fifth contour is major, with sparse labels. Each tile has a 1,024-segment bound and a 32-level limit per sampled cell. NoData cells produce no contour segments. Slope uses the same lattice; coarse map scales intentionally simplify sub-cell terrain. Contours remain transient UI data.

## Overlays and panel behavior

Player position is red. Live mobs are yellow. Gold stipple is explicitly biome potential, not proof that a spawn can succeed. Population diagnostics at the map centre distinguish source, biome, environment, time, player distance, enabled state, zero-rate/probability and population caps. Final body clearance is reported as untested until an actual spawn attempt. Map pixels never perform full collision checks.

Object outlines use existing collider world AABBs when available; complex geometry is deliberately represented by a bounding footprint. Paths retain their authored control-point polylines. These are documented approximations, not precise parcel/spline outlines or surveyed vegetation. Vegetation stipple represents configured density potential; actual deterministic providers own world vegetation.

Browser integration exercises actual Edit dispatch, one-panel reuse, two panel-cell dock targets, undocking, resizing, pen pressure, pointer cancellation, keyboard undo/redo and shortcut isolation from gameplay. Escape cancels a preview. Controls retain native labels; canvas and selectors expose accessibility labels. Viewer and creature-document guards remain independent of toolbar visibility. Physical stylus input, screen-reader navigation and manual tab/divider gestures are not certified by synthetic pointer events.

## Biomes and vegetation

Built-in biome IDs are reserved; custom definitions cannot shadow them. Inheritance remains restricted to valid immutable built-in parents, preventing custom cycles. The UI exposes existing Pine, Maple, Oak, Magnolia, Apple, Pear and Cherry providers, density, elevation/slope suitability and grass/soil/stone surface associations. These settings affect real placement and occupancy and have focused tests. Custom plant GLB resources and simulated moisture are explicitly unsupported rather than decorative saved controls.

Brush/polygon/erase/history use existing sparse operations. Connected fill is explicitly labelled a 32×24 viewport grid, not unlimited world-wide flood fill. Polygon validation rejects collapsed and self-intersecting regions. The wildlife editor accepts several eligible biomes and preserves disabled state while editing a rule. Rate labels describe attempted opportunities per game-hour per visited 32 m cell; zero rate/probability and cap-limited groups receive warnings.

## Static water and environmental queries

Existing static liquid occupancy is preserved. `Water.mjs` derives nearest bank candidates from authored polygons, circles/squares and river polylines, including their closing edge and width. Final composed occupancy verifies each candidate, so buried water or construction/session cuts do not become false positive water sources. Overlapping features follow existing operation order. Standing in water, an authored-bank distance, approximate natural-source probes and unknown distance remain distinguishable.

This is a bounded query, not an exact global hydrological distance transform: after partial burial/overrides, a closest geometric candidate may be dry while another part remains wet. Natural water uses a labelled 64-probe fallback at four radii. Limits are capped at 128 m; no unbounded search, moisture simulation or fluid solver is added. Focused tests cover gradients, overlapping lakes, paths, construction cuts, session opinions and hybrid fallback water in both rendering modes.

## Wildlife lifecycle and failures

The scheduler retains its 32 m cells, rotating 3×3 neighbourhood, one update per accumulated simulation second, eight candidate budget and 100 active generated-mob hard cap. It uses the existing temporal/astronomy clock and actual creature HTML/GLB systems. Rules and counts are namespaced by terrain ID.

Out-of-range animals become session-only dormant records with identity, species reference, last physical position, essential anatomical conditions and ownership. No scene objects, model geometry, perception histories or interpreter stacks are retained. At most 128 dormant records survive for 600 simulation seconds; oldest records are evicted when the bound is reached. Expiry and rule deletion also evict dormant records. At most two animals resume per scheduler update after source/readiness checks. Active plus dormant ownership counts against per-rule caps. Disabled rules prevent new births but allow existing dormant animals to resume. Rule deletion does not abruptly destroy nearby living animals; they are retired when they leave relevance.

Generated and dormant animals never enter authored HTML or authoring history. Closing/switching worlds clears them and disposes owned active runtimes/colliders/leases. The browser workflow damages an actual generated hare, moves away, returns and verifies the same identity and condition, then checks that a disabled rule creates no new births.

Resource resolution has a 64-entry bound and backoff, with at most three attempts for a failing resource. Unsupported ground locomotion is a permanent diagnostic for that cached definition. Explicit registry definition reload refreshes future spawn resources. Dormant animals whose immutable assembly changed are evicted instead of applying obsolete injury IDs to a new anatomy; active animals retain their established immutable assembly. Pending resource entries cannot be evicted to create an unbounded number of in-flight reads. Asynchronous model failure releases its population slot and collider. Closed-world checks prevent an asynchronous completion from recreating animals. The shared registry retains its established immutable-assembly semantics; active animals do not silently mutate when a creature document changes. Resource diagnostics include bounded error text, failure count and next retry time.

## Terrain edits near mobs

Affected mobs are checked against authoritative support/clearance, including a four-metre neighbourhood. Current safe support is preferred. Search uses the current column and eight directions at 0.5, 1, 2 and 4 metres, with a four-metre vertical limit. Every candidate uses existing source, footprint, collision and water-clearance checks. This is a bounded conservative ring search, not a global navigation query or an exact nearest-point solver.

Relocation changes physical runtime position while retaining root/home transform, identity, anatomy, injury and behavior definition. Failure sets support-invalid diagnostics and suspends unsafe movement. It does not repeat the search every frame. A subsequent relevant edit can restore support. Focused tests verify freeze, one search, recovery and unchanged authored/anatomical state.

## Persistence and walkthrough

World Map operations, biome definitions and wildlife rules remain inside the normal world HTML. Undo/redo owns changed sparse records and ordering. It retains unrelated records and original source references. Generated population, dormant records, map tiles and contours are not authored data.

To create a geographic landscape:

1. Open a temporary copy of a geographic world in Virtual World Editor. Use Edit → Edit World Map and select the intended terrain root.
2. Centre on loaded source data; use Load viewport source at a viewport of at most 512 m if needed. Inspect source classification and green/red footprint probes near the boundary. Pure geographic checkerboard regions cannot acquire fabricated elevation.
3. Create a custom biome with a new ID, built-in base, color, density, supported tree species, surface and elevation/slope bounds. Save it, then reopen the map to refresh the paint selector. Parent definitions remain unchanged.
4. Select Biomes and paint or collect a polygon. Finish once to create one history transaction. Use the bounded connected-fill command only when its visible grid extent is suitable. Inspect actual 3D vegetation as the normal streaming pipeline regenerates.
5. Select Elevation and sculpt a mountain/valley or enter an absolute height within the terrain limits. Inspect the 3D ground and map readout. Undo/redo uses the same history.
6. Select Water. For a lake, enter surface elevation and basin depth, collect a non-self-intersecting polygon and finish. For a river, choose radius as half-width, depth, descending start/end heights and drag the centreline. Water is static occupancy; path/construction operations retain their higher composition priority.
7. Open Wildlife rules, browse the canonical Brown Hare or another supported creature HTML, select one or more biomes and set rate, caps, distance, hours, slope/elevation, water proximity and exclusions. Check Population diagnostics at the map centre. Eligibility does not guarantee collision clearance or a successful random opportunity.
8. Resume simulation. Inspect real animals and independent injuries. Terrain edits underneath them trigger bounded support handling. Disabled rules prevent new births; existing animals may remain or resume from dormancy.
9. Save through the ordinary world command, close and reopen. Verify map configuration, actual elevation and source references. Enter Viewer to verify authoring remains unavailable.

## Validation and reproduction

Raw W1-H browser, native and performance JSON files record source identities and measured checkpoints. The final validation record summarizes completed checks and preservation hashes. Measured comparisons and unresolved acceptance cases are recorded below. The comparison archive is test-only; it does not participate in production resource loading.

```sh
node --import ./scripts/register-browser-test-imports.mjs ApplicationSystem/public/MetaWorld/WorldMap/WorldMap.test.mjs
node --import ./scripts/register-browser-test-imports.mjs ApplicationSystem/public/MetaWorld/WorldMap/Stabilization.test.mjs
node scripts/test-w1h.mjs browser
node scripts/test-w1h.mjs stress
node scripts/test-w1h.mjs performance
mkdir -p /tmp/nodevision-w1h-baseline/source
tar -xzf docs/WorldMapW1HBaselineSources.tar.gz -C /tmp/nodevision-w1h-baseline/source
W1H_BASELINE_ROOT=/tmp/nodevision-w1h-baseline/source W1H_TRIAL=1 node scripts/test-w1h.mjs stress
node scripts/test-w1h-native.mjs
# Only when default desktop WebGL is unavailable:
W1H_NATIVE_SOFTWARE=1 node scripts/test-w1h-native.mjs
```

Native tests use an isolated runtime root, temporary authenticated account, Notebook and Electron profile, removed afterwards. The actual Electron entry/runtime and normal authenticated APIs are used. Original user worlds and credentials are not used. Browser tests use their existing isolated Express fixture.

## Acceptance limits

A successful desktop UI run using software WebGL is not hardware performance acceptance. The available display is virtual QXL; default Electron WebGL was blocklisted. The attempted default launch and software-enabled desktop workflow are recorded separately. No physical stylus, native hardware GPU timing or screen-reader certification is claimed.

Object AABBs, path control polylines, vegetation potential, bounded contour resolution and approximate natural-water distance are intentional documented simplifications. Exact spline/object footprints, a hydrological distance field, custom plant-resource loading and simulated moisture remain outside the supported controls. Current custom inheritance is built-in-only. Dormancy is bounded/session-only, not gameplay-save persistence. Rich specialty landform profiles remain the existing W1 profiles.


## Measured performance

The controlled stress sequence ran Before 1 → After 1 → After 2 → Before 2 in fresh browsers using the same corrected fixture and archived W1 modules. Each stage has 60 warm-up and 180 measured real animation frames. The 128 m polygonal world has vegetation, a forest polygon, a river crossing terrain tiles, 50 verified simulated manual hares, eight scheduled animals from four rules, and ten live map strokes. All four runs passed the active-animal and resource-release assertions. See `WorldMapW1HComparison.json` and its four raw stress reports. The earlier `After-stress-0` is an invalid fixture attempt and is excluded.

| Synchronous operation | W1 | W1-H |
| --- | ---: | ---: |
| Mean brush commit, two trials | 23.18 ms | 2.04 ms |
| Brush p95, trials 1 / 2 | 35.2 / 31.0 ms | 3.0 / 6.2 ms |
| Forest commit, trials 1 / 2 | 21.4 / 23.8 ms | 3.3 / 2.1 ms |
| River commit, trials 1 / 2 | 21.0 / 22.9 ms | 1.5 / 1.3 ms |

The 91.2% reduction in mean synchronous brush time follows from removing eager streaming work and duplicate invalidation from input handling. Authoritative terrain/collision queries still change at commit. Streaming continues within the existing frame budget. Maximum observed tile work slices were 4.6 and 4.1 ms; the nominal 3 ms slice cannot interrupt a single tile.

After live strokes, stress mean frame time changed from 238.88 / 260.02 ms to 112.35 / 116.76 ms. This is a workload observation, **not an isolated or settled FPS improvement**: navigation and animal poses advance in real time, and 83–86 detailed chunks remained queued at the measured endpoints. Last-frame rendering was approximately 72–73 draws and 56,622–57,368 triangles for 58 animals. Individual hare-tick means overlap between versions (W1 1.44 / 1.34 ms; W1-H 1.48 / 1.23 ms). Per-animal simulation, regeneration and software rendering remain substantial costs.

A supplementary matched five-world run passed on both archived W1 and final W1-H sources. It uses 60 warm-up and 180 measured frames per world, vegetation disabled, five 1 m pans, ten cached draws and five strokes. The pan dispatch time for W1 includes synchronous map sampling; W1-H dispatch may use cached tiles or enqueue progressive work. Completion latency includes waiting for missing tiles. These are different costs and are reported separately in `WorldMapW1HBeforePerformance-1.json` and `WorldMapW1HAfterPerformance-1.json`.

| World | W1 pan dispatch | W1-H pan dispatch | W1-H pan completion | W1 brush commit | W1-H brush commit | W1 / W1-H mean frame |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| small | 4.24 ms | 0.24 ms | 0.24 ms | 12.02 ms | 0.70 ms | 29.54 / 29.53 ms |
| large | 11.94 ms | 0.28 ms | 8.08 ms | 31.46 ms | 0.50 ms | 59.38 / 75.13 ms |
| infinite | 12.26 ms | 0.18 ms | 0.18 ms | 27.14 ms | 0.76 ms | 67.90 / 74.65 ms |
| geographic | 21.38 ms | 0.22 ms | 0.22 ms | 18.04 ms | 3.48 ms | 17.38 / 17.84 ms |
| smooth | 4.22 ms | 0.14 ms | 0.16 ms | 12.24 ms | 0.62 ms | 41.29 / 36.42 ms |

Most small pans reused completed tiles; only one large-world pan needed nine new tiles. This measures geographic cache reuse, not a full uncached redraw. Raw reports include initial tile work and per-pan tile CPU/counts. The supplementary smooth-world run recorded a 69.8 ms maximum tile slice, despite other worlds staying at 3.4–3.6 ms. A tile is indivisible and the recorded slice includes scheduling/runtime pauses; this remaining hitch is not a hard 3 ms guarantee and needs further isolation. Cached marker draws increased from about 0.01–0.02 ms to 0.22–0.30 ms because the tiled view composites cached tile images, while avoiding resampling. Large/infinite frame means were worse in this supplementary pair. No large-world steady-state rendering gain is claimed. SwiftShader variability, transient regeneration and live simulation prevent deriving native GPU conclusions from these samples.

## Final verification and remaining blocker

The final validation index is `WorldMapW1HValidation.json`. MetaWorld includes the original World Map cases plus 13 stabilization cases, source/collision/representation checks and the mob support tests. The GameView suite includes existing archery and runtime adapters. Separate browser core and procedural scenarios passed 52 and 10 checks respectively. Existing creature C1/C2/C3/C3.1, concealment/sword, archery, target and teleporter browser regressions passed at the recorded checkpoints.

The combined browser scenario retains all assertions. After geographic Editor, save/reopen and Viewer, it creates an edited procedural world, switches to polygonal successfully, then becomes unresponsive at the smooth-natural ground switch. The CDP evaluation deadline expires; an attempted CPU-profile stop also became unresponsive. Native Electron with software WebGL reproduced the same last stage. ReadPixels warnings were observed but do not establish the cause. The separately executed procedural scenario and direct terrain-runtime style tests pass. The five-world benchmark can open a smooth world successfully; it does not exercise that representation-switch sequence. This remains an integration failure requiring isolation, not a proven headless-only or GPU-only limitation.

`WorldMapW1HNativeCore.json` records a successful earlier native core workflow. `WorldMapW1HNativeExtendedFailure.json` records the extended failure; `WorldMapW1HNative.json` is an earlier core checkpoint and must not be read as an extended pass. Default native WebGL was blocked in this virtual QXL environment (`WorldMapW1HNativeHardwareAttempt.json`). Physical stylus behavior and hardware GPU performance remain unverified. No full native or combined-workflow acceptance is claimed.

The browser runner has bounded CDP/fixture timeouts and captures failed results. The native wrapper launches the actual Electron binary in an owned process group and kills that group on deadline, preventing a timed-out test from leaving its own desktop processes running. These are test-harness changes, not production rendering workarounds.

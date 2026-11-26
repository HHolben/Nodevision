> W1-H stabilization and current acceptance status: [WorldMapEditorPhaseW1H.md](WorldMapEditorPhaseW1H.md). That report documents the shared hybrid-source policy, incremental tiles, true contours, lifecycle fixes and measured commit improvements. Production acceptance remains open because the combined multi-world smooth-ground switch is unresolved. The W1 measurements below are historical checkpoints.

# World Map Editor — W1 implementation record

## Authoritative architecture

The ordinary world HTML `nodevision-metaworld` script remains authoritative. Each existing `procedural-voxel-world` may contain `worldMap: {version:1,operations,biomes,wildlife}`. Operations are sparse metre-space disk, polyline or polygon records, not a competing heightmap or map file. Original seeds, geographic raster snapshots, GeoTIFF references and DEM bytes remain unchanged.

Composition is source procedural/geographic/map elevation → World Map elevation/biome/water operations → existing path grading/excavation → constructions → existing session voxel edits. The `WorldMap/Composition.mjs` adapter supplies the same height, occupancy, biome and water queries consumed by streamed voxel/polygonal terrain. Heightfield cliffs remain heightfield transitions; this does not create caves or overhangs. Existing volumetric tools remain responsible for those.

Existing terrain roots, manually authored objects and mob runtimes are retained. A map transaction calls the live terrain generator, invalidates affected chunk bounds plus feature/normal halos, updates terrain/vegetation LOD, and records a compact `kind: session` history transaction through the established history stack. Source and unrelated world objects are not copied into each map transaction. Mesh-cache entries outside the affected bounds remain reusable. Small bounded feature lookup caches are reset after a composition change; live unrelated geometry remains resident.

## Map and authoring workflow

Open **Edit → Edit World Map** in Virtual World Editor. The command is restricted to Editor toolbar modes and independently checks world-authoring permissions. Creature documents and unsupported worlds are rejected. Viewer cannot open the authoring panel or invoke its bridge. Repeated activation reuses the panel.

The existing floating inventory-panel shell supplies docking/undocking, movement between panel cells, tab integration, resizing and closing. Expand enlarges the workspace. The map uses a fixed 640×480 backing canvas and 8-pixel sampling cells; a cached background avoids terrain resampling while drawing a cursor/stroke. Its finite viewport can pan over an infinite world without allocating a world-size texture. Source-unavailable/NoData areas are shown as a checkerboard. Use Load viewport source to prepare a bounded geographic/map window (at most 512 m); unavailable coverage remains visibly distinct. Select the terrain root when the world contains multiple supported terrains.

World X/Z are horizontal metres, map Y points toward increasing Z. `pixelToWorld`, `worldToPixel` and cursor-anchored `zoomAt` preserve world positioning under pan/zoom. Terrain-local horizontal coordinates subtract the terrain root position, then divide by the established .25 m voxel size only at the generator boundary. Vertical controls are world elevations; stored operation heights subtract the terrain root Y while retaining the existing height-limit offset convention. The coordinate readout shows elevation, biome and source validity. Shift-drag or middle-drag pans; the wheel zooms.

Select Elevation, Biomes or Water before editing. Radius and strength use metres; falloff ranges from zero (hard edge) to one. A dragged brush creates one operation and one history entry on release. Pen pressure is aggregated per stroke; individual samples do not yet retain pressure curves. Escape/pointer cancellation discards the uncommitted stroke. Polygon tools collect vertices; Finish polygon commits once. Undo/Redo use the normal world history. Select an existing feature to update numeric properties, drag a vertex with the vertex tool, or remove the feature through the same history. Slope, contour bands, paths, object markers, vegetation potential and wildlife-biome potential can be toggled; the potential overlays are approximate, not complete environmental-condition diagnostics.

Supported height operations are raise, lower, local sampled smoothing, flatten/absolute target, terrace, mountain/ridge, valley, plateau, sharp cliff and source restoration. Mountain/ridge/valley share deterministic radial/polyline profiles. Smoothing stores sampled target elevations rather than recursively resampling its own output. These are bounded heightfield operations, not a new volumetric sculpting engine.

For biomes, choose a built-in type or create a custom definition in **Biome definitions** with stable ID, name, color, density and an optional built-in base. Reopen the map to refresh its paint selector after adding a custom biome. Paint a brush, draw a polygon, or use **Fill connected biome in viewport**. The bounded 32×24 flood fill follows connected current-biome cells and records compact scanline polygons. Erase restores the source biome. Tree placement reads authored biome density through the existing deterministic vegetation provider; authored vegetation objects are not randomly replaced.

For a lake/pond, select Water and collect a closed region. Set surface elevation and optional basin depth, then finish the polygon. Rivers/streams use a dragged centerline, radius as half-width, depth, and start/end elevations. Upward downstream profiles are rejected with a useful diagnostic. Voxel water occupancy, existing water rendering/materials and the established liquid-volume query represent actual water. This is authored static water with channel geometry; there is no fluid-flow, swimming, drowning or buoyancy simulation added here.

## Opening and troubleshooting

Open the world HTML in **Virtual World Editing**, then choose **Edit → Edit World Map**. The command is intended for world editing; it is unavailable in Virtual World Viewing, ordinary HTML editing, and creature documents. If no world is ready, authoring permission is denied, or no supported terrain exists, the status bar reports why the map could not open. Switch to an editable world with a supported streamed terrain and try again. When the world contains several terrain roots, use the map panel’s terrain selector; selecting a root before opening the panel is unnecessary. Use the panel’s close button to close it and the docking control to dock it.

The integration previously registered mode names without spaces, while the toolbar matches the actual spaced mode names exactly. It also registered the callback only in the legacy callback table, whereas the current toolbar loads a dedicated callback module. The command now uses the actual editor modes and callback loader, and refreshes its creature-document visibility when a world finishes loading.

The visible-toolbar regression `node scripts/test-world-map-toolbar.mjs` uses a disposable authenticated workspace and actual Chromium pointer input. It checks the real menu and panel, repeated focus, close/reopen, Viewer → Editor, document-tab return, HTML editor exclusion, a simulated creature context and denied authoring. It does not substitute the simulated context for an end-to-end Creature Designer test. The W1 and W1-H browser workflows passed with their reports redirected to temporary storage; W1-H also exercises the existing docking API. The W1-H.1 combined terrain workflow reached procedural map commit, but attempts with 90- and 180-second deadlines timed out during subsequent terrain settling; it was not verified to completion. Original Notebook and creature assets were not modified.

## Wildlife rules and runtime

In **Wildlife rules**, browse existing creature resources, select a canonical built-in or Notebook creature HTML, choose an eligible biome, and configure the numeric conditions. Custom creatures use the same registry and GLB leases as manual insertion. A rule stores stable ID, creature path/species ID, enabled state, biome, rate, group bounds, local/world caps, player distance, probability, elevation/slope bounds, active hours and exclusion circles. Saving validates finite ranges, resource paths and consistent bounds. Target elevations are also checked against terrain height limits. To edit a rule, choose Edit and select its resource; disable/remove controls use the same map history.

The scheduling clock advances only while the world is unpaused. The scheduler reads the existing temporal controller; one game-hour is 3,600 simulation seconds. Active-hour conditions use the existing astronomy clock and timezone when present. A rate is attempted opportunities per game-hour per visited 32 m scheduling cell, not a per-render-frame probability. One bounded population update runs per accumulated second. It rotates over a 3×3 neighborhood around the player, makes at most eight candidate attempts per update, applies per-rule local/global caps, and imposes a hard 100 generated-mob cap per world. Large elapsed gaps do not create catch-up storms.

Creature definitions resolve asynchronously outside candidate evaluation. Initial functional anatomy must support ground locomotion. No species-name shortcut grants swimming/flight or other capabilities. Candidate placement checks source coverage/readiness, authored biome, slope, dry ground, elevation, exclusion circles, player distance, probability, optional water proximity (sixteen bounded half/full-radius probes), and the existing footprint/body-clearance query before `createMob` instantiates an ordinary runtime.

Generated mobs have unique runtime IDs and independent anatomy, perception, skills and behavior, while sharing immutable species and model resources. They are marked `runtimeGenerated`, excluded by the existing serializer, and never enter authoring history or dirty HTML. Disabling a rule prevents new spawns; nearby existing animals remain alive. Animals beyond their configured relevant distance plus 32 m are removed. Closing/switching worlds disposes owned mobs and colliders. Injury and individual identity are session scoped and do not survive removal/unloading. Map previews never create animals merely to show suitability.

## Bounds and persistence

A terrain supports at most 1,024 operations, 256 points per operation, 64 custom biomes, 32 wildlife rules and 1 MiB of sparse map configuration. Resource paths remain within Notebook/BuiltIn. There are no generated raster arrays, map viewport state, brush previews, live animal positions or mesh caches in saved HTML. Operations apply only where the underlying source is valid; brush footprints may be clipped at coverage boundaries. Infinite procedural worlds use signed coordinates and bounded query caches.

## Verified behavior and evidence

Final unit verification passed all **72 MetaWorld test files**, **11 GameView test files**, **15 focused map cases** and **14 focused mob cases**. All eight compatibility browser workflows passed: C1, C2, C3, C3.1, concealment/sword, bow, target and Raycasting Teleporter (including imported models). `WorldMapW1Validation.json` records preservation hashes, report identities, current source identities and acceptance limitations.

The final focused map suite covers 15 cases: coordinate inversion and zoom anchoring; negative coordinates; authoritative elevation and occupancy; source restoration; absolute/terrace/ridge/valley operations; water occupancy, river gradient and solid-support query ceilings; biome restoration; malformed/budget/terrain-height rejection; polygon interiors and closing-edge falloff; frame-independent paused scheduling; actual procedural and geographic forest-versus-meadow vegetation; and ordered sparse undo/redo retaining unrelated metadata. A separate mob regression verifies physical support changes after raising/lowering terrain, preservation of authored state, and editing suspension.

The browser fixture uses actual GameView and the real Edit callback in an isolated temporary Notebook. It verifies panel reuse, bounded canvas, graphical brush edits, unchanged geographic metadata, undo/redo, actual bounded meadow hare spawning, unique transient identities, normal HTML save/reopen with authoritative elevation retained, cleanup and Viewer restrictions. The harness checks SHA-256 identities of `Notebook/test.html`, original Brown Hare models/texture/license and the canonical creature document against prior preservation evidence before each browser run. Source DEM resources are never written.

Reproduce the principal checks from the repository root:

```sh
node --import ./scripts/register-browser-test-imports.mjs ApplicationSystem/public/MetaWorld/WorldMap/WorldMap.test.mjs
node scripts/test-w1.mjs browser
node scripts/test-w1.mjs performance
node scripts/test-w1.mjs stress
```

Browser commands require permission to bind a local HTTP server and launch Chromium. All temporary world HTML is created under `/tmp`, served through existing Express/static/file adapters, and removed after the run.

## Performance evidence

The five-world benchmark uses a real 800×600 GameView, fixed seed 42, load radius 1, vegetation disabled, five map pans and five committed brush strokes per world, followed by 60 warmup and 180 measured RAF frames. The map backing canvas remains 640×480. Raw results and source identities are in `WorldMapW1Performance.json`; functional browser evidence is in `WorldMapW1Browser.json`.

| World / representation | Uncached map mean ms | Brush commit mean / p95 ms | Frame mean / p95 ms |
| --- | ---: | ---: | ---: |
| 50 m procedural / voxel | 5.20 | 12.66 / 14.70 | 27.25 / 36.30 |
| 1,000 × 2,000 m / polygonal | 6.42 | 20.22 / 26.60 | 52.80 / 70.20 |
| Infinite / polygonal | 14.54 | 28.10 / 31.50 | 68.76 / 92.50 |
| Geographic cached raster / voxel | 20.10 | 16.10 / 18.60 | 17.59 / 23.90 |
| 50 m smooth natural / polygonal | 4.24 | 11.42 / 14.30 | 36.22 / 44.40 |

Cached redraws averaged 0–0.01 ms at the browser timer's precision. These compare cached versus uncached redraws in one workload; they do not establish an overall FPS improvement against the previous release. The software-rendered large/infinite frames are slow. Brush commits still include synchronous generator/cache invalidation and can consume most of a frame. The panel samples 4,800 bounded cells on a cache miss; geographic source lookup can therefore take over 20 ms. Asynchronous map tiling and incremental cache maintenance remain performance follow-up work.

The separate stress benchmark uses vegetation enabled, a 128 m forest polygon, a river crossing terrain tiles, 50 manually instantiated real hare runtimes, four wildlife rules and ten live brush commits. Wildlife-generated animals are counted separately from those fifty. Sequential stages measure regeneration and ongoing rendering together; stage-to-stage differences are not a controlled optimization A/B test. Results are in `WorldMapW1Compatibility-stress.json`. The successful checkpoint recorded 12,000 hare tick calls, 44.02 ms source-frame mean, 53.62 ms after forest regeneration, 51.43 ms with river, 52.58 ms with fifty hare instances plus eight scheduled animals, and 61.97 ms after repeated strokes. Large forest/terrain and river commits took 29.2 and 38.4 ms; repeated small commits averaged 23.28 ms. Per-instance tick samples averaged 0.0058 ms at coarse timer precision and are not an isolated all-mob frame cost. Population scheduling accumulated 93.6 ms across 65 updates, including loading/spawning.

Two final repeat attempts stalled during Chromium startup before the page loaded and were stopped; the earlier successful results are retained. The stress script now snapshots per-stage counters instead of retaining mutable references and asserts fifty actually simulated runtimes; those added diagnostics await a successful repeat. Earlier per-stage chunk counters in the retained report all reflect the final counter object and must not be used for stage deltas. Final support-query ceiling changes passed unit regression after the successful browser/benchmark checkpoint. These limitations prevent a final performance sign-off.

Chromium uses SwiftShader. Native GPU cost, GPU timer queries and production hardware FPS have not been measured. Heap readings include garbage collection, pooled resources and terrain cache growth; they are not isolated per-feature allocations. Short synchronous samples can quantize to zero. Reverse-order repeated trials, prolonged locomotion/backtracking and a hardware walkthrough remain necessary for performance sign-off.

## Remaining acceptance work and follow-up

W1 has an integrated authoring and runtime foundation, but full production acceptance is **still open**. Follow-up W1-H should address these exact gaps:

- Full interactive docking/tab/keyboard/accessibility walkthrough and production coverage across all terrain sources/representations, including hybrid procedural-outside coverage. The existing source-validity gate currently clips edits outside a mapped source even where hybrid terrain can render procedural fallback.
- True interpolated contour lines and complete vegetation/construction/wildlife diagnostic overlays. Current contours are bands, paths are control-point polylines, object markers are approximate, and wildlife potential shows eligible biomes rather than every condition. Idle player/mob marker refresh currently follows map redraws.
- Rich specialty landform profiles (asymmetry, irregularity and independent ridge end taper), per-point pressure curves, and precise clipping previews. Generic bounded profiles are implemented; true volumetric cliffs/overhangs remain with existing voxel tools.
- Rich custom-biome vegetation species/material/suitability controls. Current custom definitions provide color, density and built-in base inheritance; rule schema supports several biomes but the current rule UI selects one. Reserved built-in ID overrides should receive a clearer UI policy.
- Exact water-distance/moisture/environment queries and comprehensive hydrology interaction testing across paths/constructions/overlapping sources. Current static water uses authoritative occupancy and approximate proximity probes; it adds no fluid, swimming or buoyancy simulation.
- Population conservation across revisited/unloaded regions, persistent animal identity/injury if desired, configurable rate carryover, and exhaustive resource-failure/multiple-terrain stress tests. Current cell timestamps are bounded/session-only; animals removed out of range are not serialized. Capability validation currently supports ground locomotion; it does not implement flying/aquatic spawning.
- Safe relocation search when a terrain edit traps an existing mob beneath an obstruction. Current support resampling verifies footprint and clearance and preserves authored state; if no safe support exists it declines relocation.
- Incremental/asynchronous map tile generation and cache invalidation to reduce large brush stalls, plus repeated controlled native-hardware performance measurements. No native performance acceptance claim is made.

These are W1 acceptance follow-ups, not permission to replace the existing engine or defer actual terrain/biome/water/spawning behavior to decorative overlays. No Phase E2 tree geometry is introduced.

## Manually registered imagery (session III)

The World Map now has an initial terrain-local image layer workflow with source retention, affine control points, preview and persistent opacity/ordering. See [historical imagery and manual registration](nodevision-historical-imagery.md) for the workflow, limits and unverified browser acceptance. Imagery is not automatically georeferenced or draped on 3D terrain.

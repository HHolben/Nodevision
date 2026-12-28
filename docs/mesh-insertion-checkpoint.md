# Mesh insertion development checkpoint

## Status

- MESH-1: Implemented format-neutral indexed topology for the six primitives in `MeshPrimitives.mjs`. Geometry tests cover winding, nondegeneracy, closed solids and parameter validation.
- MESH-2: A shared Insert > Mesh menu, six vector icon buttons, active-panel routing and Control Mappings metadata are present. Actual Chromium mouse clicks reach all three editor handlers on the tested fixtures. Full dropdown, tab-switching and accessibility acceptance remains outstanding.
- MESH-3: STL insertion, selection, bounded snapshot history, loose-geometry warning and revision-aware saving are implemented. Full editing and persistence acceptance remains outstanding.
- MESH-4: OBJ insertion appends new source records without rewriting existing records. Point records are parsed, vertex grabs preserve unrelated source text, and insertion/source history and revision-aware saving are present. Other topology operations still use the old lossy serializer. Do not treat OBJ preservation as complete.
- MESH-5: GLB insertion uses shared topology and insertion-only undo/redo. GLB save is deliberately blocked; transformations and general geometry edits do not have complete history. Full persistence, round-trip feature preservation and vertex editing remain outstanding.
- MESH-6: Primitive Properties integration is not implemented.
- MESH-7: No acceptance matrix is complete. `scripts/test-mesh-insertion-browser.mjs` checks physical sub-toolbar clicks and dirty state, not the full required workflows.

## Findings and architecture

Graphical editor host activation cleared `activeActionHandler` without restoring STL, OBJ or GLB handlers. The editors now register host-scoped activation contexts, so toolbar commands can reach the active document after activation. The topology generator represents local coordinates; adapters translate to the orbit target. STL stores a single editable topology and Nodevision metadata for loose geometry. OBJ's reduced parser and old serializer cannot preserve every record during all existing mesh operations. GLB's existing Three.js scene editing has no safe save path; overwriting without a complete feature-preserving round trip would risk data loss.

## Verification and outstanding risks

- `node --test` passed for the generator and selected toolbar/controls tests.
- The browser click smoke test passed for six buttons in each of one populated STL, one populated OBJ and one empty GLB fixture. It used the production editor panel but did not verify the resulting topology, dropdown clicks, save/reopen, or history.
- STL and OBJ revision-aware saves, undo/redo coverage beyond insertion, GLB history and save, format metadata preservation, Properties, empty and populated variants, unsaved-close behavior, multi-document switching and external conflict handling require targeted tests.

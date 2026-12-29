# Mesh insertion development checkpoint

## Evidence and current status

- **MESH-1 — Implemented and unit tested.** `MeshPrimitives.mjs` creates indexed topology for all six primitives, with dimension/segment validation. Unit tests cover finite nondegenerate faces, winding, welded closed solids and subdivisions.
- **MESH-2 — Implemented, partially browser verified.** The shared Insert > Mesh menu, six vector buttons, active-panel routing and Control Mappings metadata are present. Chromium mouse-click tests reached all six insertion handlers in populated STL and OBJ fixtures and an empty GLB. The dropdown and undo/redo were clicked in the tested fixtures. Visual screenshots, theme/hover review, multi-document routing and independent fixtures remain outstanding.
- **MESH-3 — Partially implemented and browser verified.** STL insertion, selection, bounded snapshots, loose-geometry warning and revision-aware save exist. A populated STL browser test clicked each insertion button and inspected cumulative saved vertex counts. Properties, warning acceptance/cancellation, individual round trips and the complete editing workflow are outstanding.
- **MESH-4 — Partially implemented and browser verified.** OBJ insertion and vertex, edge and face extrusion append source records rather than regenerating the original source. Vertex grabs now rewrite only selected coordinates, preserving unrelated precision, spacing, comments and fields; cancel restores the source-backed geometry. Unit tests cover these cases. Untextured edge slicing now patches source records, preserves metadata and resolves affected negative vertex references; unit tests cover positive/negative indices, CRLF, comments and material records. Slicing textured or normal-indexed edges, edges before later vertex declarations, and free-form geometry is deliberately blocked until it can be represented safely. These changes are not yet browser verified. A populated OBJ browser test verified insertion, vertex extrusion and the original source prefix after saving. Edge/face extrusion remains independently unverified. Boolean operations still invoke a lossy serializer which can discard comments, groups, texture coordinates, normals and smoothing records; full source-preserving editing is outstanding.
- **MESH-5 — Partially implemented, unit tested and partially browser verified.** The append-only GLB writer retains original JSON records and binary data, writes points as glTF POINTS, and uses revision-aware Save and copy-style Save As. An independent parser and loader verified a saved populated fixture with materials, embedded texture, camera, animation, extension and seven appended nodes. This browser fixture used a static animation; a later change makes it move, but the browser run for that version is blocked. Unit tests now exercise a moving Three.js animation and restoration of its live pose, including when serialization throws. Unknown animation bindings and edits to the original scene are conservatively blocked. Some original-edit detection is conservative and does not fully distinguish every possible authored edit on an animated property; skeletal/complex bindings and editor keyframe changes need further work. GLB insertion, movement and geometry/parameter changes have history. Delete/Backspace and undo/redo for newly inserted objects are implemented but not yet browser verified; original-object deletion is blocked. Rotation, scaling and general editing history coverage are incomplete. Reopening turns inserted nodes into original scene nodes, so subsequent edits to them cannot yet be saved. Save As creates a copy and leaves the original document owner and dirty state in place. External conflict handling and undo/redo across save boundaries need browser verification.
- **MESH-6 — Partially implemented and browser verified.** GLB newly inserted primitives expose validated Properties; the cube-width change and undo/redo were tested in the browser and inspected in saved geometry. The other GLB parameters need independent UI tests. STL and OBJ do not yet provide equivalent Properties. Parametric metadata is not restored when a standard GLB is reopened.
- **MESH-7 — Outstanding.** The complete 18-combination campaign, independent fixtures, screenshots, all three compound workflows, close/reopen, cross-document behavior, conflict handling and visual review have not been completed.

The GLB writer is tested independently for each primitive's vertex coordinates, topology count, mode and transform. Its test also rebuilds from an immutable baseline after edits/removal without duplicate appended nodes. This verifies the writer, not the newly added deletion or repeated-save controls in the application. Empty primitive lists now preserve the original GLB verbatim, including the bufferless case.

## Acceptance matrix

Legend: **P** = partial evidence listed below; **—** = not established. None of these rows has passed the requested independent-fixture acceptance campaign. Insert P means a toolbar click reached the editor; for STL cumulative saved vertex counts were checked and for GLB the writer was also independently exercised. GLB cube Properties and transform P include UI undo/redo and serialized checks. Other GLB undo/redo P denotes the insertion menu check, not full operation history. Save/reopen P for GLB denotes the populated multi-primitive static-animation fixture checked by an independent loader, not an independent fixture for that row. The STL vertex cannot be represented as a standalone STL triangle and requires the loose-geometry warning.

| Format | Primitive | Insert | Properties | Transform | Undo/redo | Save/reopen |
| --- | --- | --- | --- | --- | --- | --- |
| STL | Vertex | P | — | — | — | — |
| STL | Plane | P | — | — | — | — |
| STL | Ellipse | P | — | — | — | — |
| STL | Cube | P | — | — | P | — |
| STL | Sphere | P | — | — | — | — |
| STL | Cylinder | P | — | — | — | — |
| OBJ | Vertex | P | — | — | — | P |
| OBJ | Plane | P | — | — | — | — |
| OBJ | Ellipse | P | — | — | — | — |
| OBJ | Cube | P | — | — | P | — |
| OBJ | Sphere | P | — | — | — | — |
| OBJ | Cylinder | P | — | — | — | — |
| GLB | Vertex | P | — | — | — | P |
| GLB | Plane | P | — | — | — | P |
| GLB | Ellipse | P | — | — | — | P |
| GLB | Cube | P | P | P | P | P |
| GLB | Sphere | P | — | — | — | P |
| GLB | Cylinder | P | — | — | — | P |

OBJ vertex save P refers to source-preserving extrusion and save; it does not establish full independent primitive persistence or ordinary close/reopen. The STL loose-vertex warning acceptance and cancellation have not been tested through the UI. The incomplete compound workflows are: **A STL — not run; B OBJ — not run; C animated GLB — only the static-animation populated save/Save As and independent parse/loader portion was run**. No Mesh toolbar screenshots have been produced.

## Verification and next work

- Passing focused Node suites: mesh generator, OBJ source vertex and slicing helpers, GLB writer, GLB animation signature, save dispatch, Properties lifecycle and document revisions, using `node --import ./scripts/register-browser-test-imports.mjs --test ...`.
- Prior browser passes: `NV_MESH_FORMATS=triangle.obj node scripts/test-mesh-insertion-browser.mjs` and `NV_MESH_FORMATS=complex.glb node scripts/test-mesh-insertion-browser.mjs` (the latter before the fixture's animation was changed to move). Browser tests require the local server's elevated permission in this environment.
- The latest browser rerun was not executed: automatic approval review could not complete because the account usage limit had been reached. Do not bypass the review; retry after it is available or obtain user guidance.
- Next prioritize safe authored-vs-animated tracking, reopened GLB edit support and full history; implement STL/OBJ properties and safe topology editing; then run the independent browser matrix, screenshots, conflict tests, warnings and three workflows. Preserve unsupported-edit checks while doing so.

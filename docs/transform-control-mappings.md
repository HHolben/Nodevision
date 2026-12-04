# Transform control mappings

## Integration and scope

The existing shared command registry now supplies default keys and descriptions for `transform.grab`, `transform.rotate`, `transform.scale`, `transform.confirm`, `transform.cancel` and `transform.axisX/Y/Z`. The existing Control Mappings reference merges those definitions with toolbar metadata; Draw → Transform remains a separate command that opens the toolbar. `CommandShortcuts.mjs` only matches an event against the existing registry: it does not install a global listener or create a second registry. Existing editor-owned listeners keep their selection, focus and session semantics. The shared command dispatch handlers currently execute against the active raster selection; other editors use their existing contextual handlers with the shared defaults.

The panel is a read-only reference. There is no user-facing shortcut editor or persistence mechanism connected to it in the inspected application. The older `loadKeyboardShortcuts.mjs` reads a separate optional settings file but has no callers here and is not the Control Mappings UI. Runtime command registration can override a default for the current page, but that is not a persisted user setting. No new settings store or editor was added.

## Editor audit

| Context | Behavior and conflicts |
| --- | --- |
| PNG/JPEG | G, R and S start modal translation, center-pivot rotation and scaling of a selected pixel mask. Enter commits one history entry; Escape cancels; X/Y constrain grab or scale. Toolbar buttons call the same transaction. Selection and preview stay separate from committed pixels until confirmation. |
| SVG | Existing selection grab, rotation and scale use G/R/S from the shared command defaults. Existing modal numeric input, R-prefixed unit/original-axis controls, Enter and Escape are retained. |
| STL | Existing selected-vertex grab, rotate and scale use G/R/S from the shared defaults. Existing rotation axis X/Y/Z and confirmation/cancellation remain available. Ctrl/Cmd+S is not consumed as scale. |
| OBJ | Existing G grab uses the shared default; E extrusion remains unchanged. No equivalent modal rotate/scale operation was identified in this editor. |
| GLB | Existing mesh-vertex grab uses the shared G default and is restricted to its active panel. Other movement and mesh operations remain unchanged. |
| GOX voxel | G already opens build settings. Its selected-voxel move/rotate preview is parameter-driven rather than the same pointer-modal operation; G was not reassigned. |
| NBT | The editor uses S for camera movement and has select/place/delete block tools; no corresponding selection transform session was found. |
| Virtual world | Existing movement and pointer-driven object gizmos have distinct controls; no global G/R/S listener was added. |
| World map | The map has vertex dragging and parameterized imagery registration, rather than the same modal selected-object transform. |
| Graphical HTML | Image/canvas handles offer pointer resize and rotation, but the editing surface is text-editable and does not expose the equivalent cancellable modal command. Text input remains untouched. |

The raster listener checks active panel ownership, available selection, editable targets, open modal dialogs and the existing Session action gate. A modal operation blocks conflicting selection mutations; changing panels or disposing the editor cancels the preview. The existing native-image clipboard, raster history, SVG overlay and format-specific save behavior are reused.

## Verification

The authenticated production browser harness `node scripts/test-raster-img1-browser.mjs` uses disposable PNG, JPEG, SVG, STL, OBJ and GLB fixtures. It passed 177 scripted checks at device-pixel ratios 1 and 2, covering selection shapes, pointer-driven raster transformations and mask rotation, confirmation/cancellation, undo/redo, text and dialog focus, Session veto, runtime registry override, Control Mappings, active-tab ownership, lifecycle cleanup and image save/reopen. It also checks SVG G/R/S, STL G/R/S and X/Y/Z, OBJ G/E and GLB mesh G. Its pointer and keyboard events are scripted, not a substitute for physical input testing. The normal Chromium sandbox remains enabled. The prior raster zoom matrix and SVG overlay checks are retained.

Eight focused command, raster and toolbar test files and 17 SVG test files pass; the authenticated HTML editor regression also passes. A broader SVG run had 17 passing files and three failing sketch-recognition files: `PencilSketchAngleFit.test.mjs`, `PencilSketchTriangleFit.test.mjs` and `ShapeRecognition.test.mjs`. The same assertions fail against a clean archive of HEAD, independently of this change.

The dirty-source audit flags three pre-existing oversized editor modules: `GLBeditor.mjs`, `ModelFamilyEditor.mjs` and `STLeditor.mjs`. This work changes their existing keyboard handlers but does not attempt an unrelated rewrite of those large modules. All new command and raster modules pass the mechanical line-count and header checks. Other simultaneous workspace changes were left intact.

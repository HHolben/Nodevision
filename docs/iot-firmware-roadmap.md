# IoT firmware editor: roadmap and checkpoint

Checkpoint: 2026-12-19. This is an incomplete implementation, not an LED-controller release.

## Current behavior

New File accepts a name ending in `.nodevision.iot.ino` or `.nodevision.iot.cpp`. The graphical-editor module map resolves those compound extensions before `.ino` and `.cpp`, and opens the IoT source and hardware configuration editor. The source textarea and hardware controls share one source buffer and the existing revision-aware family text session. The user can select the classic ESP32 Dev Module profile, add or remove named GPIO assignments, edit source, and save and reopen through the existing document machinery. The selected target describes intended hardware, not a connected device. GPIO 34, 35, 36 and 39 are input-only; the initial deliberately restricted profile excludes flash, bootstrapping and other pins until board-specific capabilities are modeled. This profile does not verify a user's particular board or attached circuit.

This editor does not generate code, compile, simulate, host a webpage, connect to a device, or flash firmware. The legacy Flash Board UI explicitly refuses the new `.nodevision.iot.ino` type. It is not a replacement for a server-side device authorization boundary; existing legacy Arduino routes must not be reused as the IoT flash backend without that integration. No physical device was accessed.

The existing New File overlay takes arbitrary filenames; no special template is required. File Manager has an IoT icon and a distinct Arduino or C++ tooltip; its full navigation and Graph Manager navigation have not yet been exercised for these types. The source editor is a textarea, without syntax highlighting or compiler diagnostics. Graphical changes use the browser text undo mechanism where supported; a Chromium fixture covers undo/redo, two independent editor hosts and a rejected external-revision conflict. Other browsers, fallback history behavior, Save As, close and unsaved protection need broader production coverage.

## Format version 1

The document is ordinary UTF-8 C++/Arduino source. Optional configuration is stored on one line as `// @nodevision-iot-v1 BASE64`, where BASE64 is UTF-8 JSON. The current exact schema is `{ "version": 1, "board": null | "esp32-dev-module", "pins": [{ "name": "identifier", "gpio": 18, "direction": "input" | "output" }] }`. Pin identifiers and GPIO assignments must be unique. Unsupported fields, versions, invalid encodings, malformed or duplicate markers, unsupported pins, and invalid direction/capability combinations prevent graphical changes; they do not cause source replacement. The metadata parser places a 64 KiB bound on encoded metadata and does not evaluate source. No credentials are modeled or permitted as metadata fields. Metadata is not encrypted, and must never contain secrets.

The graphical editor only changes its metadata line; arbitrary includes, comments, formatting and unsupported C++ are opaque. Reading and saving an unchanged document preserves its original bytes via the existing family text session. Edited documents retain supported UTF-8 BOM and uniform line endings; the existing encoding guard refuses to serialize invalid UTF-8, binary data, and mixed line endings. Concurrent disk revisions are handled by the existing document-revision save flow. No generated regions exist yet. A future format version must define migration, bounded validation, unknown-field preservation or refusal, and generated-region hashes/conflict resolution before code generation can modify a document. Never infer graphical logic from arbitrary C++.

## Architecture and boundaries

* The shared `ModuleMap.csv` resolves editor/viewer modules. The existing generic text session owns dirty state, revision checks and activation per host. The IoT editor stores no independent authoritative document copy.
* The existing HTML editor has extensive selection, transaction, resource and inert-script handling; investigate its document ownership and isolation before embedding it. Do not run user webpage scripts in the privileged workspace. Graph Manager uses Cytoscape, while the existing Arduino editor uses Blockly loaded from a remote CDN and regenerates a whole sketch; neither is currently suitable as an unmodified, offline, source-preserving IoT logic editor.
* The current Arduino CLI routes and Flash Board panel predate the required device authorization and operate on notebook sketches. They do not establish the required identity-bound authorization and exclusive session. The application device service already provides registry, permissions, protected operations, discovery, sessions and cleanup; add a trusted programming provider there before exposing IoT flash. Do not use the legacy route as a bypass.
* The repository has a bundled Arduino CLI; compilation still needs a constrained adapter, isolated sketch directory with a valid sketch name, explicit invocation, cancellation, diagnostics, artifact collection, and dependency discovery. Never execute document-provided commands or install dependencies on open. Arduino CLI discovery in an isolated empty configuration found no installed platforms; index/network access was blocked in the test sandbox.
* A future block library must publish only implemented blocks with typed data/execution ports, explicit execution ordering and bounded event processing. Detect invalid connections, cycles, missing references and unsupported targets before generation. Simulation must interpret only supported blocks, never arbitrary C++.
* Future generated network bindings must default to private variables, enforce firmware-side types/ranges, require explicit remote actions and authentication, and keep safety decisions on the device. Generated firmware must not depend on Nodevision or cloud services. Generated resources need collision-safe encoding and target-specific storage.
* Existing sampled-signal sessions and waveform components are candidates for serial plotting; do not bypass Device Management for serial access.
* The portable package declares `ApplicationSystem/public/**/*` as an asset and the Linux installer copies the project tree. New public modules therefore match the existing asset patterns, but a production package/install and update have not been exercised for this work.

## Milestones

| Milestone | Status and remaining work |
| --- | --- |
| IOT-1 | Partial: extension resolution, editor registration, source session, ordinary filename creation and File Manager icon/description. Two-host ownership and undo/redo pass in a Chromium fixture. All opening paths, Save As, close and cross-browser history need verification. |
| IOT-2 | Partial: strictly validated versioned hardware metadata and opaque source preservation. Complete richer schema, migrations, generated-region conflict handling and broader round-trip coverage. |
| IOT-3 | Partial: source and hardware controls share a session; four independently dockable panels and shared graphical transactions remain. |
| IOT-4 | Not started: reuse HTML editor and isolated preview. |
| IOT-5 | Not started: typed graphical logic, block definitions and validation. |
| IOT-6 | Not started: variables, events, bindings and authenticated transport. |
| IOT-7 | Partial: restricted classic ESP32 pin profile and validation. Board details, peripherals and graphical board views remain. |
| IOT-8 | Not started: deterministic code generation, source mapping and conflict resolution. |
| IOT-9 | Not started: bounded simulation and simulated LED acceptance. |
| IOT-10 | Not started: contextual commands, toolchain adapter and compilation. |
| IOT-11 | Not started: authorized Device Management integration and Flash. |
| IOT-12 | Not started: serial monitor and instrumentation. |
| IOT-13 | Not started: physical ESP32 acceptance, requiring explicit authorization. |
| IOT-14 | Not started: other boards and toolchains. |

## Acceptance and next step

Run `node --test ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/IoTDocument.test.mjs` and the extension test with `node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditorParts/IoTExtensions.test.mjs`. `node scripts/test-iot-editor-browser.mjs` uses a temporary Notebook, production editor and save route, and Chromium; it requires a local loopback listener. The fixture passed for configuration, source, save/reopen, undo/redo, independent hosts, invalid pins and a rejected external revision. It is not an ordinary application-startup or installed-build test. The existing authenticated `node scripts/test-family-production-browser.mjs` regression passed against its temporary production server after the shared session changes; that test did not exercise the IoT editor.

Next: complete and browser-test the remaining source/history and file lifecycle paths, especially Save As, close and ordinary startup. Then integrate a safely isolated, shared-model webpage editor and implement a small typed variable-change-to-digital-output graph and bounded simulation before generation. Do not report simulated, compiled, or physical LED acceptance until each full workflow actually passes. A physical flash requires separate explicit user authorization and the complete device authorization/identity/confirmation flow.

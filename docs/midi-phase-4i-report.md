# MIDI Phase 4I investigation report

## Status and findings

This is an incomplete investigation, not a claim that the reported delays are resolved on the affected machine. The viewer is a separate implementation from the graphical editor, and the earlier 4H benchmark did not exercise it. In the initial headless full-workspace observations, the viewer formatted and mounted all staff notes and repeated toolbar activation on pointer, mouse, click and focus events. For 100 and 1,000 synthetic notes, viewer opening was 1,649 and 3,084 ms and returning to the viewer was 528 and 1,710 ms respectively (one observation per size). These observations are not a controlled statistical baseline.

The viewer now limits each staff preview page to 128 notes, bounds the piano-roll canvas and beat grid, retains per-view playback state, and avoids redundant activation. Switching from a viewer to the graphical editor also previously could select a stale editor's file: the toolbar action changed context before resolving the file. It now captures the active viewer's selection before matching or mounting the editor. A browser regression reproduces this with two viewers and a failed editor load for another file.

## Invalid header and file pipeline

The File Manager selects a notebook path; the FileView renders it through `ViewMidi.mjs`, whereas the Graphical Editor loads it independently through `MIDIeditor.mjs`. Both request the notebook asset and use `response.arrayBuffer()`. The editor's `MidiDocument.mjs` throws `Invalid MIDI header` when the first chunk identifier is not `MThd`; its caller previously presented that parser error as a generic load failure. No affected user file or response was available, so the actual cause of that user's error is unknown. In particular, no evidence establishes that Nodevision corrupted their file.

The shared `midiFileLoading.mjs` now checks HTTP status and binary headers before parsing, and distinguishes network, access, not-found, empty, truncated, HTML/JSON, base64 text, invalid header and unsupported RIFF/RMID cases. It does not silently decode base64 or accept malformed files. RMID is explicitly unsupported; no container is rewritten. Fetch uses byte-preserving ArrayBuffer conversion. Diagnostics capture only the first 16 bytes and response metadata, and are opt-in. Parser errors beyond header validation retain their parser messages; not every malformed structure has a unique classification.

The viewer and editor use independent cancellation and generation checks. Viewer render identity prevents stale results replacing a newer view; closing an editor aborts its request. Separate viewers own their playback tools and DOM. First viewer-to-editor opening still makes a second request and parses a separate document. Reuse of bytes or mutable editor state across these owners has not been implemented; invalidation and unsaved edits need a safe ownership design.

## Measurements

The repeat run in `midi-phase-4i-repeat.json` uses a disposable signed-in application and synthetic files. Open and first editor values are single observations; switch samples are ten correlated CDP input dispatches per size, not physical presentation timing. Instrumentation adds overhead. These numbers are not a promise for the user's device.

| Notes | Viewer open (ms) | First editor open (ms) | Return to viewer (ms) | Return to editor (ms) |
| --- | ---: | ---: | ---: | ---: |
| 100 | 895 | 1,716 | 34 | 24 |
| 1,000 | 632 | 1,148 | 42 | 25 |
| 10,000 | 694 | 1,565 | 44 | 34 |
| 50,000 | 1,011 | 1,998 | 38 | 30 |

For the 100-note repeat, viewer response arrived 49 ms after its load operation began; parse finished at 51 ms, piano roll at 66 ms and staff at 242 ms. Editor parse/index finished at 37 ms, score mount at 97 ms, and first mode-layout operation ran from 98 to 906 ms. These are elapsed marks within an operation, not additive independent timings, and exclude earlier selection and setup. For 50,000 notes the corresponding viewer marks were 33, 110 and 233 ms for parse, piano roll and staff; editor parse/index and score mount were 286 and 319 ms. Subsequent mode-layout reuse was approximately 1–2 ms in that run. First editor opening remains a major unresolved cost. Recorded viewer opening long tasks reached 387 ms; a long task correlates with the interval and is not by itself proof of a particular function's responsibility.

The trace `midi-phase-4i-trace.json.gz` contains 58 Layout events (152 ms aggregate), 75 UpdateLayoutTree (107 ms), and 329 Paint (71 ms) across its captured interval; events can overlap and include unrelated work. It does not prove presentation timing or isolate the 4G 286 ms task. No new long-session heap analysis was completed. Phase 4G's listener and heap observations remain relevant but do not prove absence of leaks in this revision.

## Changes and verification

The changes cover `ViewMidi.mjs`, FileView activation/setup/update, MIDI editor loading, graphical host and panel activation, tab context, MIDI mode layout reuse, shared MIDI loading and opt-in diagnostics, and the Graphical Editor toolbar path selection. The viewer's piano roll still caps extracted notes at 200,000 and its playback scheduler retains its existing 12,000-note limit; it labels the former. Its staff preview is paginated. SMPTE preview timing is approximate. These are not claims of universal MIDI compatibility.

Passed commands:

- `node ApplicationSystem/public/utils/midiFileLoading.test.mjs` — response classification, binary preservation and supported synthetic SMF variants.
- `node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/utils/midiFileLoading.test.mjs ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/*.test.mjs` — loader, document and score tests.
- `node scripts/test-midi-viewer-phase-4i.mjs` — two viewers, retained SVG and playback ownership, pagination, stale response, errors, correct toolbar target and repeat editor reuse.
- `node scripts/test-midi-workspace.mjs` — multi-document isolation, undo/redo, dirty close guard, server-backed save, delayed loads, dense multitrack lossless undo, and retained editor SVG.
- `node scripts/test-midi-browser.mjs` — browser regression passed.
- `git diff --check` — passed.

Browser suites required loopback access to disposable local servers; the restricted sandbox initially rejected listening with EPERM. There was no authorized real-world MIDI fixture in this investigation. Format 0/1/2, running status, SysEx, unknown meta events, SMPTE and truncation have synthetic unit coverage in the loader/model tests, but real-file interoperability and every malformed input are not established. Existing editor save tests cover canonical bytes; viewer preview is not the canonical save representation.

## Capture diagnostics on the affected machine

Open developer tools Console before reproducing and run:

```js
window.__nvMidiLoadingDiagnostics = { enabled: true, records: [] };
window.__nvMidiActivationProfile = { enabled: true, captureStacks: true, records: [] };
window.__nvMidiLongTasks = [];
window.__nvMidiLongTaskObserver = new PerformanceObserver(list => window.__nvMidiLongTasks.push(...list.getEntries().map(e => ({start: e.startTime, duration: e.duration}))));
window.__nvMidiLongTaskObserver.observe({type: 'longtask', buffered: true});
```

Record a Performance trace with screenshots, open the MIDI viewer, switch to the editor, then select another tab and return. In Console export the application records with:

```js
copy(JSON.stringify({loads: window.__nvMidiLoadingDiagnostics.records, activation: window.__nvMidiActivationProfile.records, longTasks: window.__nvMidiLongTasks}, null, 2));
```

Save the Performance trace separately. To stop collection run:

```js
window.__nvMidiLoadingDiagnostics.enabled = false;
window.__nvMidiActivationProfile.enabled = false;
window.__nvMidiLongTaskObserver.disconnect();
```

The load records omit paths and full content but include the first 16 bytes, HTTP metadata and error messages; stack traces and the browser trace can contain paths or other sensitive context. Review before sharing. The instrumentation does not yet correlate every operation under a single parent ID, collect all lifecycle errors automatically, or export a complete report with one UI action.

## Remaining work

1. Profile and reduce initial editor workspace and toolbar setup, particularly the observed ~809 ms first mode-layout interval, and repeat on the affected machine.
2. Design safe document/byte reuse for the first viewer-to-editor transition, with explicit reload and dirty-state invalidation, then measure first usable content and input responsiveness.
3. Repeat controlled independent comparisons, including dense and real authorized files, and characterize browser long tasks, layout and paint. Existing samples do not support meaningful p95 claims.
4. Extend format and error coverage, lifecycle/listener stress, memory analysis, and real-device capture. Verify large-file UI responsiveness and save/reopen across supported formats.

## Follow-up: first layout and toolbar initialization

Nested layout instrumentation showed that in one 100-note run the first MIDI layout spent about 478 ms loading File Manager and 423 ms loading the virtual keyboard, compared with about 6 ms constructing layout nodes. The auxiliary panel tabs were each globally activated twice during mounting, rebuilding workspace context and toolbars while the MIDI editor was being opened. For newly created empty auxiliary cells, their tabs now mount without publishing global active context; existing cells retain the regular activation path. A browser regression verifies that the controls mount, the editor remains active and the keyboard can subsequently be selected.

Initial MIDI editor state also published tempo and clean state through separate full toolbar updates. Those values now join the existing MIDI toolbar publication. In a subsequent instrumented run, the 100-note editor opened in 800 ms and the mode-layout interval was 144 ms, including 64 ms for File Manager and 20 ms for the keyboard. A 1,000-note editor after layout reuse opened in 564 ms. These are single non-paired observations; they indicate remaining work and do not establish a statistically controlled performance improvement or screen presentation timing. The follow-up records are in `midi-phase-4i-layout-followup.json`. The viewer and editor still make separate first-load requests.

After these changes, the full viewer, workspace and browser MIDI scripts and the follow-up benchmark passed. The additional panel-test command documented in the progress log had three passes and two test-harness failures: missing `MutationObserver` in one Node environment and a source-extraction SyntaxError in another. They remain unresolved and do not establish a product regression or a clean full-suite result.

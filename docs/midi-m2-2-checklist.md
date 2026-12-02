# MIDI M2.2 score layout and long-score verification

Status: **implemented and verified for the supported synchronous PPQN editor, viewer and publication paths**. The limitations below remain open; this is not a claim of complete engraving, full MIDI playback fidelity, or universal performance. M2.3 has not been started.

## Cause and implementation

The multitrack editor used a single horizontal timeline, while publication had separate wrapped measure layout. Reconstruction temporarily shrank the renderer and the browser clamped horizontal scroll to the beginning. The viewer also stopped extracting after 200,000 notes and scheduled only the first 12,000 notes or 600 seconds. These were application limits, not MIDI measure limits. Large graphical surfaces and repeatedly processing entire scores also made long scores impractical.

The editor now defaults to shared, density-aware, measure-aligned systems with aligned staves, per-track clefs, rests, lyrics, barlines and numbering. Key signature changes start a new system; a mid-measure change explicitly splits that measure without changing its number or canonical time. Note spelling and accidental state are calculated per key and measure. Dense measures grow horizontally instead of dropping events. Continuous presentation remains available for scores without a mid-score key change; attempting it for such a score leaves wrapped presentation selected with an explanation.

System virtualization mounts the visible range plus overscan; intervals are indexed so distant rendering does not traverse every earlier written segment. Zoom and resize restore a musical tick anchor. Direct measure navigation, beginning/end navigation, track switching and zoom-aware pointer geometry operate on canonical events. Playback, save, publication and print use the complete document, not the mounted editor systems. The synchronous PPQN viewer uses the same score-layout architecture and schedules audio in a rolling window. Its prior extraction and playback cutoffs are removed. Publication still uses content-addressed runtimes and the existing isolated HTML host and authorization policies.

## Verification

| Area | Evidence and status |
| --- | --- |
| Layout and interaction | Deterministic tests cover measure and meter construction, key changes and accidentals, multi-staff alignment, system/tick coordinates, dense measures, hit testing, virtual mounting, viewport anchors, long sustains, serialization, and distant edits. Chromium exercised actual wrapped selection, drag, deletion, undo/redo, track hide/show and active-track selection at 125% zoom, lyric edit, resize, direct measure navigation, and save/reopen. |
| Score sizes | Disposable three-track 8, 32, 128, 512 and 1,024-measure files all passed the same production Chromium workflow, including a distant viewer page and beginning/distant playback progress. The 1,024-measure file contained 10,267 notes; measure 768 remained editable and the complete end and note data survived reopening. The one-track and three-track Node fixture runs are in [measurements](midi-m2-2-measurements.json). |
| Continuous and M2.1 | The authenticated M2.1 workflow passed in wrapped and continuous modes. Both exercised authored rest duration edits, mixed note/rest selection, Shift rest selection, inferred-rest materialization and undo, between-event caret placement, sequential insertion with later event shifts, lyrics, verses, melismas, clipboard, save and reopen. [M2.1 reconciliation](midi-m2-1-punch-list.md) distinguishes these from deterministic-only cases. |
| Viewer, publication and print | The actual viewer displayed noteheads, navigated to distant measures and retained its anchor after resize. A production HTML workflow inserted and configured two score widgets, saved and reopened them, and opened a relocated standalone publication with all six systems in each widget. The Letter and A4 PDFs each had nine pages; page images were inspected, including measures 1–12 of both published scores, clefs, rests, lyrics and system continuity. The representative printout has generous whitespace and dense passages can still look crowded; this is not a comprehensive professional engraving audit. |
| Runtime integrity and isolation | The generated runtime filename's SHA-256 matched its bytes. Integrity tests exercise old/current versions, tampering, restoration and rejection of invalid identities. The production HTML image/media/score browser fixture passed with the existing isolated frame, resource authorization and SVG protections; SVG script execution and external SVG requests remained blocked. |
| Regression suites | 449 MIDI, viewer, publication, HTML, resource, media and security tests passed with loopback-enabled route tests. The production HTML resource fixture and both M2.1 layout workflows passed. Syntax and diff checks are recorded below. |

## Browser measurements

Single sequential runs in headless Chromium on Linux x64, Intel i3-1315U, 1200 × 900. Times are milliseconds, rounded; they include application and host scheduling overhead and navigation includes an intentional 150 ms wait. Browser heap is a sampled process value, not a peak or score allocation. The exact checks and values are in [browser measurements](midi-m2-2-browser-measurements.json); these are not performance guarantees.

| Measures | Notes | Open editor | Parse | Navigate | Zoom reflow | Edit | Save/reopen | Viewer | Mounted systems | Sampled heap MiB |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 8 | 86 | 2538 | 4 | 337 | 216 | 218 | 2279 | 111 | 4 | 16 |
| 32 | 326 | 2394 | 6 | 344 | 104 | 137 | 2043 | 194 | 4 | 15 |
| 128 | 1287 | 2529 | 10 | 437 | 149 | 468 | 1820 | 198 | 4 | 33 |
| 512 | 5134 | 2930 | 41 | 584 | 262 | 389 | 2283 | 524 | 4 | 77 |
| 1024 | 10267 | 3569 | 155 | 837 | 417 | 941 | 1835 | 318 | 4 | 148 |

The Node benchmark measures initial layout and separate beginning/middle/end model edits as well as reflow and serialization; it does not measure browser rendering. Browser timings measure one distant graphical edit, not three independent positions or peak memory. Playback was observed advancing through a running audio context; subjective listening was not performed.

## Remaining limits and follow-up

- The layout explicitly rejects more than 10,000 generated systems; a request to segment an exceptionally long sustain or silence in one operation has an explicit safety error. These are rendering guards, not canonical measure limits. Standard MIDI variable-length delta limits remain enforced. Browser memory, DOM dimensions and practical maximum score length are not established.
- Format 2 and SMPTE viewer notation retain the older approximate paginated preview. The viewer's oscillator playback is simplified and does not establish full tempo-map, instrument or controller fidelity; long piano rolls compress to a bounded canvas.
- Key-signature spelling handles standard signatures and explicit chromatic accidentals but is not a full enharmonic or voice-aware engraving engine. Polyphonic collisions, exceptionally long lyrics and unusual measures need broader visual review. The print fixture does not establish print completeness at 1,024 measures; deterministic tests establish full system coverage and the representative publication was printed completely.
- Existing standalone publications retain their exact content-addressed runtime. The isolated HTML viewer currently hosts only the current verified runtime version; older distinct runtime digests fail closed until the documented compatibility work is completed. No frame sandbox, CSP, DMS or resource authorization boundary was relaxed.
- Subjective audio listening, physical printer output, assistive-technology review, and cross-browser/device measurements were not performed.

Standards and syntax: all 279 changed or new JavaScript files passed `node --check`, and `git diff --check HEAD` passed. The dirty-file audit checked 256 first-party files and reported only the existing `panelTabs.mjs` length violation (495 code lines, 506 at HEAD). The separate native-module audit also flags the third-party vendored `parse5.mjs` for the first-party size/header rules. These are existing or vendor exceptions, not new MIDI module violations; neither audit is a substitute for a complete manual standards review.

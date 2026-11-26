# P7 final remediation and certification

## Outcome and initial state

P7 is **not certified**. The CSV controller latency regression has been restored to its intended test environment and now passes without dropping its work-bound, undo, save or selection assertions. Three pre-existing SVG geometry assertions and the HTML form default-method disagreement remain unresolved; fresh authenticated browser certification is blocked. No new waveform features, application runtime dependencies, user documents, commits or destructive Git operations were introduced. The initial tree was already extensively dirty and contained the HTML, toolbar, audio and unrelated geospatial work listed in the [preceding audit](nodevision-p7-final-completion-audit.md); it was preserved.

## Environment and approval

The fresh ordinary-sandbox command `NV_P7_HTML=1 timeout -k 3s 25s node scripts/p6-dropdown-workspace.mjs` exited 1 before browser assertions with `Error: listen EPERM: operation not permitted 127.0.0.1`. Earlier current-environment Chromium smoke testing with its normal sandbox also failed `setsockopt: Operation not permitted`. The existing regression launches Chromium without `--no-sandbox` and creates a disposable authenticated runtime and notebook.

The new brief requested use of the supported approval mechanism. An elevated invocation of the same disposable regression was submitted for automatic approval review. **Automatic review rejected the action**, citing the earlier user prohibition on requesting elevated permissions; it did not evaluate application assertions. This is an approval/environment blocker, not a test pass or a demonstrated application defect. No workaround, security-setting change, public server or disabled sandbox was used. A permitted browser-capable environment needs local loopback binding, Chromium sandbox startup and local DevTools communication. There were no fresh screenshots.

## Five original failures

All five were individually reproduced before modifications. The initial failure log is represented by the retained [prior sweep](nodevision-p7-final-direct-tests.log); current results are in the [remediation sweep](nodevision-p7-remediation-direct-tests.log).

| Failure | Cause and investigation | Correction / final classification |
| --- | --- | --- |
| CSVEditorLatency | The previous generic runner used `register-browser-test-imports.mjs`, but this test was written for `csv-editor-test-loader.mjs`, which stubs presentation services while running the real CSV controller/model. The dedicated loader was stale after waveform-session and grid-zoom imports were added, and its lightweight element fixture lacked `insertBefore`. | **Corrected test invocation and test harness.** The loader now supplies explicit stubs for these out-of-scope presentation services, the element fixture supports the method called by the controller, and `run-direct-tests.sh` dispatches this test to its designated loader. All original assertions execute and pass, as do adjacent CSV model, range and history tests. This does not test waveform UI, native input or browser painting. |
| PencilSketchAngleFit | The gapped-side fixture is accepted as an angle, but diagnostics put the fitted corner near (79.1, 84.7) rather than the bend near (36, 28), producing segment B length 56.9 instead of the required >90. The classification and selected geometry are both meaningful; no tolerance was relaxed. | **Unresolved unrelated issue.** The fitting implementation is an 841-line existing application module and correcting its hypothesis/assignment logic while meeting the fewer-than-200-line rule entails a substantial independent extraction and recognition project, outside P7. |
| PencilSketchTriangleFit | The three-side fixture fits vertices near the intended triangle but reports `closure-too-weak`: closure score 0.378, closure error 22.39 with tolerance 12; threshold is 0.42. Its closure assessment uses fitted vertices and sample-order local corners. | **Unresolved unrelated issue.** The existing 747-line fitter needs investigation of corner/closure scoring and safe modularization; the assertion was not weakened. |
| ShapeRecognition | The sinusoidal input is classified as `polyline` with confidence 0.784; simplified segments contain angles below the 142-degree intentional-corner cutoff, and the highest-confidence candidate wins over the smooth-curve candidate. | **Unresolved unrelated issue.** Distinguishing deliberate corners from sampled smooth curvature needs a general recognition rule and broad shape regression; the existing implementation is 691 lines and was not changed. |
| formElementDefinitions | Current template emits `<form id="…">`, for which HTML's default method is GET; the test expects explicit POST. Both conflicting lines are already present together in commit `e11a6c9f`. No project requirement establishing either intended default was found. | **Unresolved unrelated issue.** Changing GET to POST or changing the expectation would choose a submission policy without evidence; neither was changed. |

The SVG diagnostics use isolated fixture calculations, not browser-rendering tests. The three implementation modules are already oversized and the numerical symptoms above do not establish a safe minimal solution preserving all recognition modes. They are not identified as P7 document corruption, but remain visible failed tests.

## Current regression and performance evidence

`sh scripts/p7-remediation-regressions.sh > docs/nodevision-p7-remediation-direct-tests.log 2>&1` reran all 121 distinct files in the prior inventory, continuing after failures. **117 exited zero and four failed**: the three SVG recognition tests and the form test listed above. The CSV test is included and passes with its proper loader. Some DOM-dependent poetry checks explicitly skip. The runner and individual output are retained; exit-zero Node tests do not establish browser behavior. No expectations were weakened.

`sh scripts/performance-regressions-direct.sh docs/nodevision-p7-remediation-performance.json 2` completed two separate shell-launched counterbalanced sets. Synthetic 5m-frame, 512-bucket synchronous waveform reduction had five correlated samples per process: median 12.94 ms (12.73–14.03) and 12.49 ms (12.30–12.62). The 50k-note MIDI model parse yielded one observation per process, 225.80 and 183.10 ms; index construction 46.74 and 38.73 ms. These are Node computation only and do not measure opening, file I/O, toolbar activation, physical presentation or real browser memory. The retained `WaveformSummary` and related scientific CSV/waveform, Layers, MIDI and lifecycle tests passed in the sweep. Prior P3/P4/P5 workspace numbers remain historical; no fresh compatible workspace comparison was possible.

## Acceptance matrix and independent verdicts

| Requirement / prior state | Current investigation and result | Remaining boundary |
| --- | --- | --- |
| A. Direct regression remediation | **Incomplete:** 117/121 pass; CSV invocation repaired, four unrelated failures remain explicitly classified above. | Determine the form policy and separately remediate the three SVG recognition cases without violating module standards. |
| B. HTML structural insertion | **Blocked** for fresh certification; historical P7-R5-E/F passed scoped h2 → Bold → paragraph and representative structural splits. | Rerun the current retained script in an authenticated workspace; preserve literal Bold insertion behavior. |
| C. HTML selection and transactions | **Blocked** for fresh certification; historical post-fix traces include the exact detached-selection assertion, unchanged history and deliberate root recovery. Current direct selection/history tests pass. | Real pointer/keyboard recovery, active closure and stale async context need current browser verification. |
| D. Save and reopen | **Blocked** for fresh certification; historical semantic tree comparisons and continued edits passed for the retained fixtures. | Repeat live/serialized/saved/parsed/reopened comparisons and further editing on current source. |
| E. References | **Incomplete:** prior actual Footnote insertion, link identity and undo are recorded. | Persistence, reopen and independent active-editor ownership remain unverified. |
| F. Media | **Blocked:** current direct tests cover configured widget and delayed host discard, not media insertion. | Execute local fixture selection, insertion, path/structure, save/reopen and owner switching. |
| G. Toolbar hierarchy and geometry | **Incomplete:** earlier four-viewport workspace geometry and current direct hierarchy/cache tests have scoped evidence. | Current browser interactions, zoom/resize, command execution and full context matrix remain open. |
| H. Cross-editor ownership | **Incomplete:** earlier HTML two-editor and WAV/MIDI retained-switch cases passed within scope. | Current representative HTML/SVG/CSV/WAV/MIDI/PDF/EPUB/INO/world/map/File View/File Manager cases remain open. |
| I. Mixed-widget lifecycle | **Incomplete:** 30 prior File View replacements and direct delayed-widget tests are narrower than the requirement. | Run 30 representative mixed widget/editor cycles with ownership and resource observations; visible counts alone cannot prove leak freedom. |
| J. WAV/MIDI functional regression | **Complete within explicitly defined scope:** direct model, Layers, loader and waveform numerical tests pass; prior workspace runs cover selected actions. | Current authenticated playback, retained panel and provider ownership checks remain blocked. |
| K. WAV/MIDI performance | **Incomplete:** fresh computational probes and historical P3/P4/P5 observations are retained. | Comparable current workspace opening, nested menu, widget and retained activation measurements require browser access. No threshold or physical-presentation claim is made. |
| L. Scoped standards | **Complete within explicitly defined scope:** latest dirty JS auditor checked 64 files, zero mechanical violations, one CSS manual-review item; syntax checks and tracked `git diff --check` pass. | Qualitative architecture, all dynamic imports, accessibility and repository-wide conformance are not established. |
| M. Overall P7 | **Blocked:** mandatory authenticated Media, mixed lifecycle, editor ownership and current HTML regression evidence are absent. | Obtain permitted loopback/browser execution and complete the specified workspace checks. |
| N. Waveform roadmap | **Incomplete for P7 closure; independent planning may proceed.** | Once mandatory P7 checks pass, `waveform-phase-w8-scientific-csv.md` identifies W9 measurement cursors as a candidate next phase; verify later roadmap work before starting. Optional caches, multiresolution and worker work do not themselves block P7. |

The detailed prior architecture and scoped historical observations remain in the [completion audit](nodevision-p7-final-completion-audit.md), [HTML report](html-editor-p7-r5-document-integrity.md), [toolbar report](nodevision-toolbar-hierarchy-regression.md), and P2–P5 performance reports. They are not presented as fresh results for subsequently modified code.

## Standards and stylesheet review

`node scripts/audit-dirty-standards.mjs --json` checked 64 dirty JavaScript files with zero mechanical failures and exited 1 because `globalToolbar.css` needs manual review. The checker covers syntax, headers, line counts and static import resolution, including untracked JS. `node scripts/audit-application-lines.mjs` scanned 2,863 files and found 256 pre-existing oversized modules; this is a separate legacy backlog. `git diff --check` passed for tracked changes; untracked scripts and logs were reviewed separately. These are scoped checks, not an application-wide standards or accessibility certification.

Manual review of `globalToolbar.css`: toolbar and sub-toolbar selectors use their IDs or toolbar-specific classes; dropdown panels specify bounded viewport width/height and `overflow: auto`, while nested placement/flipping is delegated to toolbar JavaScript. The nested-menu indicator is scoped to `.toolbar-dropdown-button[aria-haspopup="menu"]`; dropdown classes are shared within toolbar UI, so selector behavior should still be checked in all contexts. Several spacing, font and color defaults are fixed values; the dropdown text/background expose variables but complete customization and dark-theme contrast were not established. Actual geometry, clipping, overflow and zoom behavior cannot be certified without the browser.

## Files and remaining permitted procedure

This session changed `scripts/csv-editor-test-loader.mjs`, `scripts/run-direct-tests.sh`, and `ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/CSVEditorLatency.test.mjs`; created `scripts/p7-remediation-regressions.sh`, this report, `docs/nodevision-p7-remediation-direct-tests.log`, and `docs/nodevision-p7-remediation-performance.json`; and appended links to the three existing P7 reports. Other dirty and untracked files predate this work and were preserved.

In an environment where the server and normal Chromium sandbox are permitted:

1. Run `NV_P7_HTML=1 node scripts/p6-dropdown-workspace.mjs`; inspect the original stale selection, root caret, h2/Bold/paragraph, multi-editor, save/reopen and four-viewport assertions and captured screenshots.
2. Run `node scripts/p4-activation-workspace.mjs`, `node scripts/p5-toolbar-workspace.mjs` and `node scripts/test-wav-w4a-browser.mjs` sequentially, with their documented fixtures and normal sandbox. Compare only identical endpoints and retain raw output.
3. Extend or run a disposable authenticated workspace case for Footnote save/reopen, actual Media insertion and the 30-cycle mixed lifecycle plus requested cross-editor contexts. Existing P7 scripts do not currently establish those acceptance items.
4. Rerun `sh scripts/p7-remediation-regressions.sh`, standards auditors and `git diff --check` after any subsequent fixes. Keep the four existing failures visible until resolved.

No workspace result is implied by these instructions. Do not declare P7 closed until the mandatory current browser checks have actually passed.

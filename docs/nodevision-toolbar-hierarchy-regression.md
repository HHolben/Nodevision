# Toolbar hierarchy investigation

## Findings and changes

The Insert configuration distinguishes root entries from `parentHeading` children. `Insert Text` owns its text commands; `References` explicitly opts out of a dropdown and uses the sub-toolbar, while `Media` has a contextual widget. The builder filters direct children and lazy dropdown construction preserves those relationships. The root/direct-child selection code also predates the recent optimization (it is present in the parent of commit `9b676f15`). Some older root commands remain directly in Insert; their intended grouping requires further review.

The presentation has a separate defect: nested dropdowns inherit the primary dropdown's below-anchor placement, so they can cover the parent menu and look like an extension of it. Dropdowns had no vertical size limit. `toolbarDropdowns.mjs` now positions nested panels beside their parent, flips them at the right edge, and constrains panels to the viewport. `globalToolbar.css` provides scrolling and a nested-menu indicator. This does not alter configuration, cache invalidation, deferred construction, or sub-toolbar lifecycle.

## Validation

- `node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/panels/toolbarDropdownCache.test.mjs ApplicationSystem/public/panels/toolbarBuildersLifecycle.test.mjs ApplicationSystem/public/panels/toolbarWidgets.test.mjs`: passed, including a small-viewport placement test and existing cache and widget lifecycle tests.
- `node scripts/audit-dirty-standards.mjs`: modified application module passed (145 code lines at the time of the run); stylesheet requires manual review.
- `node scripts/audit-application-lines.mjs`: 2,828 files examined, 257 pre-existing violations across the repository. The modified application module is below 200 lines.

## Remaining work

This is a partial correction, not a completed regression certification. Real browser interaction, screenshots, all requested editor configurations, retained WAV/MIDI activation and menu/sub-toolbar benchmarks have not been run. Scrolling, hover transitions, and fixed-position behavior in the full application need browser verification at normal and small sizes. The root Insert entries and all editor-specific hierarchies still need review against intended behavior. No before/after performance cost or full listener-cleanup conclusion can yet be reported.

## P7-R2 validation

### Results and corrections

**Passed, browser fixture:** `node ApplicationSystem/tests/toolbarHierarchyBrowser.mjs` runs Chromium against a loopback fixture containing the actual toolbar modules, JSON configuration, styles and a disposable editable HTML document. It uses DevTools mouse input to open Insert and Insert Text and move the pointer into the submenu. At 1600×900, 1200×900 and 800×600 the submenu opened to the right; at 480×600 it opened to the left. It remained within the viewport, remained open after pointer travel, and scrolled to its end at 600px height. Bold was not a direct Insert child. Clicking References opened a nonempty sub-toolbar without a References dropdown. Geometry is retained in [browser results](toolbar-hierarchy-browser-results.json); representative screenshots are [800×600](toolbar-hierarchy-screenshots/insert-text-800x600.png) and [480×600](toolbar-hierarchy-screenshots/insert-text-480x600.png). This is a toolbar integration fixture, not the running workspace or a full HTML editor session.

**Failed then corrected:** the first browser run showed a 1600px-wide submenu at 1600×900. A fixed panel's `min-width: 100%` was relative to the viewport. The stylesheet now uses a 160px minimum. Parent-panel scrolling now closes fixed-position descendants, and a viewport resize closes open panels, so they cannot remain at stale coordinates. The fixture verifies the parent-scroll response by dispatching a scroll event; it does not yet exercise a physical wheel on the parent while the child is open. The screenshot shows the nested panel separately from its parent. The earlier assumption that the first correction was adequate was therefore wrong.

**Passed, automated unit tests:** the cache, builders, widget lifecycle, conditions, file context and contextual toolbar registry test files passed with the browser import loader. These cover selected invalidation, availability and cleanup cases, not all requested editor transitions. The dirty-source checker passed all three modified/new JavaScript modules (156, 59 and 90 code lines); the stylesheet was manually reviewed for selector scope, fixed-position sizing and overflow. The application-wide auditor examined 2,829 files and reported 257 existing violations; no modified module exceeds the limit. No circular imports or external dependencies were added.

**Incomplete:** References was checked for a nonempty sub-toolbar but its individual scholarly actions were not executed. Media construction/disposal, command execution, Styles/Edit/View interactions, deeper nesting, zoom, toolbar height changes, parent-wheel movement, resize reopening, and active editor synchronization remain unverified. Configuration and actual browser behavior have not been systematically compared for SVG, CSV, WAV, MIDI, PDF, EPUB, Arduino INO, Virtual World, World Map or File Manager. Existing tests are not evidence of listener counts across repeated real editor replacements or independent editor instances. The older root Insert entries have not been reorganized because their intended grouping has not been established.

**Unperformed:** retained WAV viewer/editor and MIDI activation benchmarks, toolbar construction and menu/sub-toolbar timing comparisons, and listener-count profiling. No performance equivalence or activation target is claimed. The fixture's geometry results are not performance measurements. Full workspace tests and screenshots before the correction are also absent. The regression is not certified resolved.

### Regression testing guidance

A toolbar test should distinguish **availability** (the applicable command exists), **hierarchy** (its configured parent is correct), **presentation** (dropdown, sub-toolbar or widget), **interaction** (ordinary input reaches and executes it), **geometry** (accessible at the viewport edge), **lifecycle** (replacement and dismissal release resources), and **performance** (access without unnecessary construction). Existence alone proves only availability. For geometry, exercise pointer travel and scrolling at normal and narrow viewports, then resize and reopen. For lifecycle, include repeated replacement and discarded asynchronous widget hosts. Compare timing only with compatible fixtures and endpoints; separate synchronous handler, state-completion and animation-frame measurements.

## P7-R3: actual workspace integration

The existing disposable workspace harness starts `ApplicationSystem/server.mjs` with a temporary runtime and notebook, launches headless Chromium, and authenticates its temporary admin account. Reproduce the HTML run with `NV_P7_HTML=1 node scripts/p6-dropdown-workspace.mjs`; loopback access and Chromium require an environment that permits local sockets. The harness uses the application's workspace and panel APIs to open `fixture.html` in Graphical Editor, then sends Chromium DevTools pointer events to the visible controls. Its document contains a heading, paragraph, bold text, hyperlink, list, table and local image. The test is not a test of opening the file by clicking the File Manager. [1200×900 screenshot](toolbar-hierarchy-workspace/html-1200x900.png), [480×600 screenshot](toolbar-hierarchy-workspace/html-480x600.png), and [raw results](toolbar-hierarchy-workspace-results.json) are retained.

At 1600×900, 1200×900 and 800×600 Insert Text opened to the right; at 480×600 it opened left. Pointer travel into the submenu and a 500ms wait left it open. Pointer selection of h2 after clicking the paragraph changed the actual editor's serialized HTML to include an h2. References opened a nonempty sub-toolbar. Hovering Media initialized 20 widget buttons. These observations do not establish correct save serialization, Bold or paragraph execution, reference actions, or a media operation. The automated geometry check does not cover all requested scrolling, hit testing, zoom, resizing, or panel arrangements.

The existing `p5-toolbar-workspace.mjs` run opened retained WAV and MIDI viewer/editor panels in the authenticated workspace, tested WAV zoom and Layers transformation, MIDI Layers track selection, independent WAV editor tabs, and active/inactive tab closing. `p6-dropdown-workspace.mjs` additionally checked context changes, lazy opening and nested File → Import. These tests use programmatic tab clicks and mouseenter events; they are not a complete cross-editor toolbar audit. The File View lifecycle case ran 30 forced replacements: its tracked `nodevision-live-file-viewer-state` listener count stayed at one and fell to zero on dismissal; a pre-discarded host did not initialize. This covers one event type and one widget, not leak freedom or the requested mixed-editor replacement cycles.

### Performance observations

One fresh browser process ran each existing benchmark; samples within a run are correlated and fixed-order. WAV uses 100k stereo frames and MIDI 100 notes. The activation endpoint is programmatic tab click to two animation frames, not physical input, completed interaction, or actual presentation. In this run the median (range, milliseconds) was WAV viewer 78.6 (59.8–163.1) with Layers closed and 80.2 (54.8–102.5) open; WAV editor 83.5 (68.3–157.5) closed and 94.4 (70.9–101.4) open; MIDI editor 83.5 (64.5–118.9) closed and 70.3 (66.1–85.4) open. Ten samples per condition came from one process. The apparent differences from historical 21–33ms viewer and 100–117ms editor observations do not establish a regression or equivalence.

In the initial-toolbar case, `createToolbar()` took 31.1ms and zero hidden dropdown panels existed before opening; its first File mouseenter handler took 18.5ms. Historical observations of 28–31ms and 8–13ms are reference values, not controlled comparisons. In a separate WAV workspace case, dirty Insert mouseenter handlers ranged 23.8–53.8ms and immediately repeated openings 0.2–1.0ms; these are synchronous synthetic-event handler durations. Nested opening, sub-toolbar activation and replacement duration were not measured. Raw samples and instrumentation are in the retained JSON; no statistical equivalence is claimed.

### Acceptance matrix

| Criterion | Status | Evidence or remaining work |
| --- | --- | --- |
| Actual authenticated application launched | Passed | Disposable workspace harness and actual panel host. |
| HTML toolbar hierarchy | Incomplete | Insert Text parent/geometry and References observed; remaining groups and full command behavior not audited. |
| Insert Text commands executed | Incomplete | h2 changed editor HTML; Bold, paragraph, other commands and save are untested. |
| References sub-toolbar | Incomplete | Opened with controls; representative actions and replacement disposal untested. |
| Media contextual widget | Incomplete | Controls initialized; local media operation and lifecycle untested. |
| Workspace geometry | Incomplete | Four sizes and pointer travel tested; physical parent-wheel, resize reopening, zoom, deeper nesting and panel arrangements untested. |
| Cross-editor transitions | Incomplete | WAV and MIDI retained editor transitions and selected actions tested; SVG, CSV, PDF, EPUB, INO, worlds and File Manager hierarchy remain untested. |
| Repeated sub-toolbar replacement | Incomplete | 30 File View replacements and one tracked listener passed; mixed HTML/WAV/MIDI cycles and broader ownership untested. |
| Representative performance | Incomplete | Activation, initial construction and primary menu measurements obtained; nested and sub-toolbar timings and independent-process comparison remain unperformed. |
| Relevant regression tests | Passed, limited scope | Six targeted toolbar test files and the workspace cases above passed. |
| Standards | Passed, scoped | Dirty checker passed tracked application modules; application auditor reported 257 existing oversized files. New scripts were manually reviewed for headers, responsibilities and line limits; stylesheet was reviewed in P7-R2. |

No new application defect was established in this phase. No acceptance criterion is blocked by a known external dependency; the incomplete checks remain work to perform. P7-R3 and full regression certification are not complete.

## P7-R4: further workspace validation

**Certification remains incomplete.** Reproduce the current HTML case with `NV_P7_HTML=1 node scripts/p6-dropdown-workspace.mjs` in an environment permitting the local server and Chromium's normal sandbox. The case uses real pointer and keyboard events in the authenticated disposable workspace. It selects text by double-click (the observed selection was `Heading`), clicks Bold, clicks paragraph, invokes Ctrl+S, reads the saved file through the server, closes the editor using the panel-tab API, and reopens it through the workspace panel API. It found the inserted bold text, paragraph and h2 after reopening. The file opening and closing steps are API-driven, not File Manager pointer operations. [HTML result](toolbar-hierarchy-p7-r4-html.json) and workspace screenshots from the run are retained.

The initial paragraph assertion incorrectly expected `new paragraph`; the actual routed callback inserted `<p>Paragraph</p>`. The corrected assertion passed. However, inspection of the serialized HTML during this sequence found `<p id="sample">` containing an `<h2>` and a `<p>Paragraph</p>` nested within the inserted bold element. This is structurally problematic HTML. Its cause and whether it predates the toolbar work have not been established, and the test does not prove appropriate caret placement or preservation of all unrelated content. The successful save/reopen checks look for inserted strings, not structural correctness after the browser reparses the file. This is a failed structure validation, not a certified successful editing workflow. No application change was made on an unproven cause.

The existing WAV/MIDI workspace benchmark was repeated with `node scripts/p5-toolbar-workspace.mjs` and normal Chromium sandboxing. Its retained-content, WAV zoom/Layers, MIDI Layers and tab-close assertions passed. In one process, 10 fixed-order samples per condition yielded click-to-two-animation-frame medians (closed/open Layers) of 82.3/74.3ms WAV viewer, 83.0/84.9ms WAV editor, and 85.5/66.6ms MIDI editor. [Raw activation samples](toolbar-hierarchy-p7-r4-activation.json) include the instrumentation and invocation records. This run overlapped part of an HTML browser run, so it is not a controlled comparison with earlier measurements. These are synthetic tab clicks and animation-frame proxies, not physical presentation or statistical equivalence.

The six prior toolbar tests plus panel-tab lifecycle, ModuleMapLoader, SVG and HTML Layers, WAV Layers, MIDI selection, HTML transactions and Media toolbar tests passed (14 test files) using `node --import ./scripts/register-browser-test-imports.mjs --test` with the corresponding paths. Scoped dirty-source audit passed; `node scripts/audit-application-lines.mjs` reported 257 pre-existing violations among 2,829 files. New workspace scripts were manually reviewed for headers and fewer than 200 nonblank noncomment code lines. CSS remains the P7-R2 change and was manually reviewed there. `git diff --check` passed for tracked changes; untracked artifacts are not covered by that command.

### P7-R4 acceptance details

| Requirement | Status | Evidence and limitations |
| --- | --- | --- |
| Bold and paragraph through the HTML toolbar | Passed | Both inserted their implemented placeholder content after pointer input. This does not establish semantic formatting of selected text; Bold is an insertion command. |
| Appropriate resulting HTML and caret | Failed | The tested sequence serialized block elements inside a paragraph and inside bold content; caret and unrelated-content preservation require investigation. |
| Save and reopen | Passed | Ctrl+S, server read, close and reopen preserved the checked inserted strings; structural correctness is not established. |
| References operation | Not tested | The P7-R3 sub-toolbar opened; no scholarly action was executed. Footnote is configured, but its successful operation was not established here. |
| Media operation | Not tested | P7-R3 initialized controls, but no local asset insertion or disposal sequence was tested. |
| Four viewport menu placement | Passed | Actual workspace pointer travel and geometry checks reran at 1600×900, 1200×900, 800×600 and 480×600. Command execution at each size and physical parent-wheel scrolling remain not tested. |
| Cross-editor behavior | Not tested | WAV/MIDI retention and selected Layers actions passed; the requested HTML/SVG/CSV/world switching and full toolbar matrix were not exercised. |
| Mixed-widget lifecycle | Not tested | P7-R3's 30 File View replacements are narrower than the requested mixed sequence. |
| Nested-menu and sub-toolbar performance | Not tested | No valid input-to-interactive timing or construction/layout breakdown was collected. |
| Retained WAV/MIDI behavior | Passed, limited scope | Existing workspace benchmark assertions passed; complete decoding, playback-resource and provider ownership audit remains not tested. |
| Automated tests and scoped standards | Passed, limited scope | Fourteen targeted test files, dirty standards checker and tracked `git diff --check` passed. Repository-wide 257 existing oversized files remain. |
| Features not implemented or not applicable | Not tested | No claim is made that any requested reference or media operation is unimplemented or inapplicable. |
| External blocker | Not applicable | No external blocker was identified; remaining work is unperformed investigation and testing. |

Recommended next phase: diagnose the malformed HTML insertion sequence and its caret/selection ownership, then complete References, Media, mixed-editor lifecycle, and menu timing validation before declaring toolbar certification or beginning further optimization.

## P7-R5 document integrity follow-up

**Failed / incomplete:** the authenticated workspace reproduction found the first invalid nesting immediately after h2, before Bold. Direct range insertion places the h2 inside the existing paragraph; paragraph insertion later repeats the same class of error inside bold text. Two attempted browser-editing alternatives produced flattened paragraph semantics or a duplicate `id` and were reverted. The current workspace regression contains a structural assertion that is expected to fail until a safe fix is implemented. See [the document-integrity investigation](html-editor-p7-r5-document-integrity.md) and [baseline trace](html-editor-p7-r5-before.json). The earlier acceptance matrix remains incomplete; no outstanding References, Media, mixed-lifecycle, cross-editor or menu performance requirement is certified by this investigation.

## P7-R5-B follow-up

**Partially passed, certification incomplete:** the actual workspace's original h2 → Bold → paragraph structural assertions now pass with a localized block split and editor transaction. Beginning/middle/end, nested formatting, link, table-cell and list-item examples passed single undo/redo checks in the disposable editor. Save/reopen checks verify content strings, not complete structural equivalence. Additional ownership, selection, persistence and large-document performance validation remains outstanding. See [P7-R5-B findings](html-editor-p7-r5-document-integrity.md) and [workspace results](html-editor-p7-r5b-workspace.json). References, Media, mixed lifecycle, cross-editor and menu latency remain deferred.

## P7-R5-C follow-up

**Failed / incomplete:** the original structural sequence and scoped semantic save/reopen checks passed, but a new real-workspace regression found that a detached selection can be relocated to the editor root and then accepted as an insertion point. The final workspace test intentionally fails on this condition. See [document-integrity findings](html-editor-p7-r5-document-integrity.md) for the exact scope, performance samples and remaining work. Toolbar certification and P7-R6 remain deferred.

## P7-R5-D follow-up

The retained detached-node stale-selection regression now passes immediately and after delayed Media widget initialization. Passive history and widget captures preserve invalidation; explicit user input and controlled caret remapping can establish a new range. The [selection investigation](html-editor-p7-r5-document-integrity.md) records the contract, tested synthetic root-caret recovery and remaining direction, IME/paste and connected-endpoint limitations. Complete document-integrity and toolbar certification remain open.

## P7-R5-E follow-up

**Partially verified:** the authenticated workspace regression passed the original structural and detached-selection scenarios. New connected-endpoint relocation, noneditable insertion and backward-selection history/keyboard defects were reproduced, corrected and covered by workspace checks. Expanded authored-attribute persistence passed for one fixture. Clipboard/IME, physical root-caret input, broader editor switching, resource ownership and independent performance comparisons remain unperformed, so document-integrity and toolbar certification remain open. See [P7-R5-E details](html-editor-p7-r5-document-integrity.md) and [workspace data](html-editor-p7-r5e-workspace.json).

## P7-R5-F practical acceptance

The authenticated workspace passed representative real clipboard, Chromium protocol composition, pointer tab/menu switching, stale-selection and structural save/reopen checks. A heading callback defect in retained HTML tabs was reproduced and corrected; the active editor now receives the heading command. P7-R5 can conclude for the explicitly tested contract in the [document-integrity report](html-editor-p7-r5-document-integrity.md), with physical OS IME, broader clipboard contexts, active-tab closing and resource/performance limits recorded there. Final toolbar integration certification remains P7-R6 and has not been started.

## P7-R6 incremental References validation

A subsequent disposable authenticated real-workspace run executed the actual References → Footnote button by pointer. It checked one note anchor and one matching definition, including their link and shared note identity, then used undo and continued the retained h2 → Bold → paragraph, history and save/reopen regression successfully. [Raw selected results](toolbar-p7-r6-footnote-workspace.json) retain the measured menu geometry. This extends the earlier P7-R4 entry; it does not certify Media insertion, all requested editor contexts, mixed-widget disposal or menu/activation timing. P7-R6 remains incomplete.

## Continuation: discarded Media widget initialization

A focused delayed-load regression exposed that the Insert Media widget could continue building controls after its host had been discarded while the ModuleMap request was pending. The widget now checks the existing discarded-host marker after asynchronous boundaries, including an Image selection context capture. A companion live-host case verifies that a configured Image family still initializes. The shared widget loader now awaits asynchronous initializers so rejected initialization promises are caught and reported instead of becoming unhandled rejections; a focused synthetic failure fixture verifies this behavior. These tests use Node substitutes and do not replace the still-blocked authenticated-workspace Media execution and cross-editor lifecycle certification.

## Continuation: directory appearance ownership

The shared toolbar cleanup did not invoke the directory appearance widget's existing cleanup hook. The hook is now registered with the shared cleanup path and is idempotent; it clears the singleton owner only when it still owns it. A direct focused test also reproduced an old asynchronous directory read overwriting a newer widget's colors. Read completions now use a revision and owner check, and save completions update widget state only while their original widget and directory remain active. Tests exercise listener removal, out-of-order widget cleanup, stale reads, and a save finishing after replacement. A user-initiated save still completes against its captured directory. These tests use a controlled DOM substitute; actual workspace pointer and toolbar certification remain open.

The directory appearance investigation also reproduced stale shared-cache writes: an older per-directory response could overwrite a newer response, and an older full refresh could overwrite a completed save. The cache now orders full and per-directory results, preserves newer committed changes across an older full response, and invalidates in-flight reads when a save succeeds. Saving one directory no longer marks unrelated directories as loaded. Direct tests cover mixed request ordering, saves, deletion, unrelated paths and widget replacement. These are controlled response-order tests, not authenticated-workspace certification; concurrent server-side writes and every external modification path were not exhaustively audited.

The related File Manager/Graph Manager directory appearance controls used the same unguarded asynchronous pattern. Their stale reads and late saves are now guarded by per-panel selection revision and disposal state; cleanup also removes the reset listener and is identity-aware. The previously oversized panel module was separated from its style installer, preserving the public mounting interface. Direct controlled-DOM tests cover a late prior selection, closure during a pending read, and a save completing after selection changes. This remains targeted module-level evidence, not full workspace certification.

## Continuation: direct toolbar and panel sweep

A direct Node sweep of 26 toolbar and panel test files passed; see [the retained log](nodevision-continuation-toolbar-tests.log). The present sandbox still blocks the authenticated workspace loopback listener and normal Chromium startup, so these results do not close the Media execution, real pointer geometry, or cross-editor workspace certification gaps.

## Final completion audit

See the [P7 final completion audit](nodevision-p7-final-completion-audit.md) for current direct-test results, fresh workspace blockers, the consolidated acceptance matrix and remaining certification work. Historical results above remain scoped to their original runs.

## Remediation follow-up

See [P7 final remediation and certification](nodevision-p7-final-remediation-and-certification.md) for the corrected CSV test harness, current direct-suite results, remaining failures and the browser approval blocker. Earlier results above remain historical and scoped.

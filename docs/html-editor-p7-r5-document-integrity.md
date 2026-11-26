# P7-R5 HTML editor document integrity investigation

## Status

**Incomplete: the defect is reproduced and localized, but no correction is retained.** The real-workspace regression now contains structural assertions and is expected to fail on the current implementation. Do not treat it as a passing certification test. Reproduce in an environment permitting loopback and Chromium's normal sandbox with `NV_P7_HTML=1 node scripts/p6-dropdown-workspace.mjs`. It uses a disposable authenticated runtime and notebook, opened through the workspace panel API, and Chromium pointer input. The P7-R4 sequence is h2, Bold, then paragraph (rather than the differently ordered list in P7-R5). The captured baseline is [here](html-editor-p7-r5-before.json).

## Reproduction and cause

The first invalid operation is h2. Before it the caret was collapsed at the end of the existing `#sample` paragraph. After opening Insert → Insert Text and clicking h2, the **live DOM** included:

```html
<p id="sample">Representative <b>bold</b> text and <a href="#target">link</a>.<h2>Heading</h2>&nbsp;</p>
```

The heading callback resolves `insertH2.mjs`, which delegates to `insertIntoContentEditable` in `insertHelpers.mjs`. That helper uses `Range.insertNode()` directly at the caret and then places the caret in a nonbreaking-space text node after the new heading. DOM Range insertion does not enforce HTML content models. It therefore puts a heading inside a paragraph. The subsequent double-click selected the inserted word `Heading`; Bold's current callback inserts the literal `<b>bold text</b>` in place of the selection using `execCommand`, rather than toggling a formatting state. After a click and the paragraph command, its independent `Range.insertNode()` implementation inserted a paragraph inside that bold element. The baseline trace records selection, range parent and offsets at each captured point. It does not establish all focus transitions or stale-range behavior.

These implementations predate the recent toolbar changes: the shared helper history reaches 2025-11-19 and paragraph callback 2025-11-20; their current versions were last changed in the March 2026 header audit. This establishes a pre-existing direct insertion mechanism, not that every possible toolbar interaction is exonerated. The invalid nesting was visible in live `innerHTML` and the editor's serialized HTML before save, so serialization is not its first cause. P7-R4 confirmed strings persisted after save/reopen, but did not retain a structural comparison after HTML parsing. Parser repair and continued editing after reopen remain unverified.

## Candidate examined, not retained

A local candidate replaced direct insertion with Chromium `execCommand('insertHTML')`. In the reproduced case h2 became a sibling, but insertion of `<p>Paragraph</p>` inside a paragraph was flattened into inline text. A second candidate used `insertParagraph` followed by `insertText`; it produced a sibling paragraph, but cloned the original `id="sample"` onto the new paragraph. Both create different integrity or semantic problems. Both source changes were reverted; no corrected HTML is claimed. A safe solution needs a localized, undo-aware split that preserves text and inline formatting without duplicating identity attributes, supports existing block containers, and validates ownership of the active editor. Undo grouping, range restoration and middle-of-paragraph splits need explicit tests before shipping it. No broad sanitization or document-wide scan is warranted by this evidence.

## Verification and limitations

Ten targeted toolbar, HTML history/transaction, Layers and panel lifecycle test files passed with the browser import loader. The scoped dirty-source standards checker passed and `git diff --check` passed for tracked changes. The application line auditor examined 2,829 files and reported 257 existing oversized files. No application source change is retained in this phase. No large-document measurement or before/after performance comparison was made. Bold variants, root/beginning/middle/end positions, nested formatting, independent instances, undo/redo, save/reparse structural equivalence, and adjacent commands remain to be tested. The current executable workspace test's new structural assertion should fail at the h2 step until a verified correction exists; the baseline trace was captured before adding that assertion.

References and Media operations, mixed-widget stress, cross-editor switching, and menu/sub-toolbar latency remain outstanding from P7-R4. P7-R5 is not complete, and toolbar certification is not complete. Continue document-integrity work before any P7-R6 certification phase.

## P7-R5-B correction and validation

**Partial correction retained; full phase acceptance is not yet established.** The current HTML editor's heading commands insert a new block with selected text or the default `Heading`; paragraph inserts selected text or `Paragraph`. Bold remains the existing literal sample insertion, replacing a selection with `bold text`; no toggle semantics were inferred or changed.

The new `htmlBlockInsertion.mjs` validates the active editor, live range endpoints and a supported insertion context. For a selection within one paragraph or heading it clones only the before and after portions, creates the new block between them, and replaces that one block in one editor transaction. Cross-block selections and blocks containing interactive controls or explicitly noneditable content are rejected without mutation. At a boundary, it omits an empty fragment unless an identified empty block needs to remain as a target. The first surviving fragment keeps the original block ID; identities duplicated across split inline fragments are removed from the later fragment. The caret is set at the end of the inserted block. A single-block replacement was chosen because an earlier implementation based on `extractContents()` made the existing DOM journal reject undo of nested formatting with `HTML history insertion moved`.

The retained workspace run (`NV_P7_HTML=1 node scripts/p6-dropdown-workspace.mjs`) passes the original h2 → Bold → paragraph structural assertions in the actual authenticated HTML graphical editor, using pointer input. It selected `Heading` and the resulting serialized section was:

```html
<p id="sample">Representative <b>bold</b> text and <a href="#target">link</a>.</p>
<h2><b>bold</b></h2><p>Paragraph</p><h2><b> text</b></h2>
```

The test saved through Ctrl+S and reopened via panel APIs, verifying expected content strings. It does not yet compare full semantic DOM before and after reparsing or continue editing after reopening. The four existing viewport checks also passed. [Raw workspace trace](html-editor-p7-r5b-workspace.json) includes live and serialized snapshots.

The same disposable editor ran direct structural checks for beginning, middle and end of a paragraph, nested bold/italic, a link, a table cell and a list item. Each checked surrounding text, unique IDs, caret in the new heading and a single undo/redo round trip. For example, a middle split produced `<p id="x">before </p><h2>Heading</h2><p>after</p>`; nested inline tags and a link destination remained on both sides while duplicate IDs were removed. These programmatic selection cases complement the pointer-driven original sequence; they are not a complete content-model test suite. Ten P7-R5 targeted test files passed with the browser import loader. Dirty-source standards audit passed (new insertion module 98 code lines), the line auditor found 257 pre-existing violations among 2,830 files, and tracked `git diff --check` passed.

The editor's existing transaction mechanism owns history and its authored-content check serializes a body clone; this change introduces no per-keystroke scanning but does invoke that existing transaction work on insertion. No 20,000-word performance measurement or before/after latency comparison was performed. Root-level, empty paragraph, blockquote, selected ranges spanning inline elements, detached/stale selections, independent editor instances, repeated undo/redo, continued typing and structural reparse equivalence remain unverified. Unsupported cross-block selections and interactive blocks currently no-op. Because these scenarios and the large-document assessment are still outstanding, P7-R5-B and full toolbar certification are not declared complete.

## P7-R5-C validation

**Document-integrity certification remains incomplete.** The original real-workspace pointer sequence passed again. The test now compares trees of element names, text, `id` and `href` from the live editor, parsed saved file and reopened editor; they matched for that fixture, including its list and table. Other attributes such as style, class and image source are not included in this comparison. After reopening, toolbar-driven heading and paragraph insertion, two undo operations, two redo operations, and a second save and reopen passed; the second save and reopened serialization matched. An additional inline operation after reopening was not tested. Four viewport sizes were exercised for menu interaction, while the editing sequence itself ran at 1200×900. Opening and closing documents used workspace APIs rather than File Manager pointer interaction.

The structural browser cases passed three successive undo/redo cycles each for beginning, middle, end, nested bold/italic, link, list and table splits. A selected range spanning inline elements was replaced with the expected selected text; a cross-block range was rejected without modifying DOM or history. In one API-driven two-editor scenario an inactive editor rejected insertion without changing either document or its history, the active editor accepted insertion, and closing the inactive editor left the active content intact. This does not cover the full requested tab-switch and stale-menu matrix. ID uniqueness and retained link destinations passed in the tested fixtures; class, style, language, Nodevision identifiers and internal reference targets need broader tests. Existing Bold still inserts literal sample bold content, not a formatting toggle.

**Failed: detached selection ownership.** The added workspace regression captures a caret inside a paragraph, replaces that paragraph inside an editor transaction, then tries to insert. Chromium relocates its native selection to the root, and history bookkeeping captures that relocated range; the command inserts at the root instead of rejecting the stale selection. The assertion `detached selection was not rejected` fails reproducibly. A narrow candidate requiring a stored range did not fix it because that stored range had already been replaced by the relocated root range; the candidate was reverted. Distinguishing a deliberate root caret from one relocated by DOM replacement requires further selection/history investigation. The final `NV_P7_HTML=1 node scripts/p6-dropdown-workspace.mjs` regression therefore fails at that assertion. The [retained earlier workspace result](html-editor-p7-r5c-workspace.json) was captured before this new failing assertion was added and must not be presented as a complete pass.

### Limited performance observations

One sandboxed headless Chromium process measured three fixed-order positions, each inside bold text, in synthetic 1,000-, 5,000- and 20,000-word documents. Times below are ranges in milliseconds, not independent-run distributions. Selection is `selection.capture`, insertion includes the existing transaction/history path, and serialization is `context.getHTML`; no physical input, saving, separate layout attribution or isolated structural-mutation timing was measured. Existing transactions read authored content by cloning/serializing the body, so insertion is not proven independent of document size.

| Words | Selection capture | Insertion and transaction | Undo | Redo | Serialization |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1,000 | 0–0.1 | 5.5–5.9 | 4.9–6.3 | 4.4–5.4 | 0.5–0.8 |
| 5,000 | 0–0.1 | 6.8–9.8 | 4.7–7.4 | 6.8–9.8 | 1.5–2.6 |
| 20,000 | 0 | 8.6–10.1 | 7.2–12.6 | 6.2–10.6 | 5.9–9.0 |

Raw observations are in the [workspace results](html-editor-p7-r5c-workspace.json). The existing retained WAV/MIDI workspace benchmark also passed its own WAV zoom/Layers, MIDI Layers, retained content and tab-close assertions; its [raw result](html-editor-p7-r5c-wav-midi.json) uses programmatic tab clicks and is not an HTML insertion performance comparison.

Fourteen selected toolbar, history, transaction, panel, Layers, WAV, MIDI and ModuleMap test files passed using `node --import ./scripts/register-browser-test-imports.mjs --test` with the paths recorded in the execution history. `node scripts/audit-dirty-standards.mjs` passed scoped JavaScript checks; the application line auditor found 257 existing violations among 2,830 files. `git diff --check` passed for tracked changes; untracked files are outside its coverage. No application-source correction was retained in P7-R5-C.

| Outstanding criterion | Status | Evidence or gap |
| --- | --- | --- |
| Original h2 → Bold → paragraph | Passed | Real pointer sequence passed structural assertions before the separate stale test. |
| Semantic first save and reopen | Passed, scoped | Element/text/ID/href tree comparison for the representative fixture. |
| Continued editing | Passed, scoped | Heading and paragraph, undo/redo and second save/reopen; no inline operation tested. |
| Selection ownership | Failed | Detached-selection reproduction above; other stale and tab-switch cases remain untested. |
| Independent editor isolation | Passed, scoped | One API-driven inactive/active insertion and inactive close; full pointer/tab matrix untested. |
| Repeated undo/redo and identity | Passed, scoped | Three cycles for seven split cases; additional attributes and reference targets untested. |
| Large-document performance | Passed, scoped | Three fixed-order samples per size; save, independent processes and layout attribution untested. |
| Complete structural and persistence coverage | Not tested | Empty/root, blockquote, additional identities, repeated persistence variants and several selection cases. |
| External blocker | Not applicable | The remaining blocker is a reproducible implementation/selection issue, not an external dependency. |

P7-R5-C and full document-integrity certification are not complete. P7-R6 remains deferred.

## P7-R5-D selection ownership

The retained workspace test reproduced the P7-R5-C failure before changes. Its original text-node endpoints were connected at offset 2; after a transaction replaced the node, Chromium's native anchor and focus moved to the connected editor DIV at offset 0. A connected native range therefore did not prove user intent. The editor selection object had retained the original node identities, but history's post-mutation bookmark capture replaced them with the relocated range. A delayed Media widget snapshot independently did the same. The retained [workspace trace](html-editor-p7-r5d-workspace.json) records revision, anchor/focus and range offsets, original connectivity, and stored-range availability at the tested boundaries; it does not instrument every internal selection-change event or command-resolution step.

The selection contract now treats endpoints retained by `HtmlEditorSelection` as invalid if either original node is detached. Passive selection-change handling, history bookmark capture, Media asset context capture and the generic save-selection snapshot do not replace invalid endpoints with an automatically relocated range. A user mouseup/keyup or trusted native input may capture a fresh selection. An operation that deliberately establishes a new caret, such as block insertion, explicitly captures that remap. Block insertion requires an editor-owned valid range before accepting the native range, and still checks the active editor and both endpoints. History restoration retains its existing explicit bookmark restoration. Closing the editor disposes the selection listeners. This is a scoped contract for detached endpoints; it does not prove validity when endpoints remain connected but their content has changed, or audit every explicit capture caller.

The original `NV_P7_HTML=1 node scripts/p6-dropdown-workspace.mjs` regression now passes using the disposable authenticated workspace and Chromium's normal sandbox. It rejects the stale command immediately and after a 50ms delay with Media initialization, without changing content or history. It then accepts an explicitly established root caret and inserts at the root; that root check uses a synthetic mouseup, not a physical root click. The original pointer-driven h2 → Bold → paragraph sequence, save/reopen, repeated structural undo/redo checks and one two-editor isolation case still pass. Native Chromium text insertion and one undo/redo also passed. A new selection unit test covers passive capture, detached endpoints, explicit root recovery and listener disposal. Fourteen selected selection/history, toolbar, panel, Layers and Media test files passed. Scoped standards audit passed; the application source auditor found 257 existing oversized files among 2,831, and tracked `git diff --check` passed.

Remaining limitations: selection direction and backward-selection restoration were not newly validated; existing restoration uses a Range and does not explicitly retain direction. Physical root-level caret input, IME/paste variants, replacement where an endpoint remains connected, all explicit capture callers, and broader multi-editor switching remain untested. The measured 1,000/5,000/20,000-word workspace samples are included in the JSON but are fixed-order observations from one process, not a before/after performance comparison. The original stale-node regression is resolved within the tested contract; complete P7-R5 document-integrity and toolbar certification remain open for the outstanding P7-R5-C and P7-R6 checks.

## P7-R5-E validation

**Certification remains incomplete.** The real authenticated workspace test, `NV_P7_HTML=1 node scripts/p6-dropdown-workspace.mjs`, passed with Chromium's normal sandbox. It retains the original pointer-driven h2 → Bold → paragraph and detached-range assertions, two save/reopen cycles, delayed widget scenario, structural split and undo/redo cases, and API-driven two-editor case. The enriched fixture includes authored class, style, language, data attributes, an image source and alt text, list/table content, and an internal link. The test compares the live, saved-parsed and reopened trees including those attribute categories, excluding editor-generated origin attributes and the transient text-target class and normalizing `/Notebook/` image prefixes. It is one fixture, not a complete HTML content-model or persistence audit. [Raw workspace data](html-editor-p7-r5e-workspace.json) includes the structural and timing results.

### Demonstrated defects and corrections

- Moving a selected node into another paragraph left the original endpoint connected while Chromium relocated the live range. Insertion then occurred at the old location. `HtmlEditorSelection` now checks that the live captured Range still has the original endpoint nodes as well as checking their ownership. The real-workspace regression verifies rejection without document, history or dirty-state changes. Replacing text within a still-connected node and other connected mutations are not generally invalidated; their semantics remain to be investigated.
- A range inside a `contenteditable="false"` flow container was accepted and modified. The block insertion guard now rejects a range whose endpoints have a noneditable ancestor within the editor. The regression verifies no document, history or dirty-state change. The invalid range was established programmatically, not through physical browser selection.
- Restoring a backward selection turned it forward. Real Chromium Shift+Left then shortened the opposite end. The existing bookmark now records direction and restores with `setBaseAndExtent` when available; the block insertion transaction preserves it when taking its initial bookmark. In the workspace, a backward single-text-node selection retained anchor 5/focus 1 through undo and restoration, then Shift+Left produced anchor 5/focus 0. Programmatically established forward and backward selections spanning bold/italic elements also restored their endpoint direction. Direction across retained tab switching and every history case is not established.

### Caller and interaction review

The editor's `selectionchange` and DOM history bookmark captures are passive; mouseup, keyup and trusted native input are treated as fresh user input. Block insertion and footnote navigation explicitly capture a controlled caret. History restores its own bookmarks; document reset clears the selection. Media asset and `saveCurrentSelection` widget snapshots use passive capture. Style/font, calligraphy, presentation restore and image-text helpers call `rememberCurrentSelectionRange` explicitly after their operations; these are intended remaps, but each asynchronous and focus-related path was not exercised. Some legacy helpers can fall back to a native range when no remembered range exists, so stale-range handling outside the tested block command is not certified. No blanket document-revision invalidation was introduced.

The workspace used actual Chromium input for ordinary text insertion, Backspace, Delete, Enter and Shift+Enter; each tested edit and undo passed, and text insertion redo passed. The direction selection itself was programmatically established; Shift+Arrow was actual Chromium keyboard input. The root-caret recovery test still uses a programmatically positioned root range and synthetic mouseup. Physical root boundaries, cut/copy, plain and formatted paste, keyboard selection across toolbar transitions, IME/composition and recovery after all invalidation variants remain unperformed. The two-editor result remains one API-driven inactive/active insertion and inactive-close scenario, not the requested full pointer-driven tab matrix. Unit tests cover selection listener disposal, but do not prove leak freedom or inspect all retained bookmarks.

The retained size fixture measured three fixed-order positions inside bold text in each of 1,000, 5,000 and 20,000 word documents, in one browser process. Selection capture measured 0–0.1ms, insertion plus existing transaction 2.9–5.9ms at 1,000/5,000 words and 3.8–4.0ms at 20,000; undo/redo and serialization samples are in the raw JSON. These are synchronous timings with no counterbalancing, independent-process distribution, separate mutation/layout attribution or save timing. They do not establish absence of a performance regression. Existing transaction authored-content checks clone/serialize the body.

Eighteen selected selection/history, transaction, toolbar, panel, Layers, WAV, MIDI, ModuleMap and Media test files passed under `node --import ./scripts/register-browser-test-imports.mjs --test` with their explicit paths. The workspace imports the changed modules and exercised the browser path. `node scripts/audit-dirty-standards.mjs` passed modified application modules; `node scripts/audit-application-lines.mjs` found 257 existing oversized files among 2,831. `git diff --check` passed for tracked changes; untracked files are not covered. The CSS changes are inherited from earlier phases and were manually reviewed in P7-R2. No external dependency was added.

| Acceptance criterion | Status | Evidence or remaining gap |
| --- | --- | --- |
| Original h2/Bold/paragraph and detached selection | Passed | Actual workspace regression, including delayed passive snapshot. |
| Connected but relocated endpoints and noneditable descendant | Passed, scoped | Programmatically established real-workspace cases; no mutation, history or dirty-state change. |
| Valid root caret and fresh selection | Partially verified | Programmatic root range and synthetic mouseup passed; physical boundaries untested. |
| Normal native editing | Partially verified | Typing, Backspace, Delete, Enter and Shift+Enter with undo; clipboard and IME untested. |
| Controlled remapping and selection direction | Partially verified | Block caret, history undo, single-node backward and inline forward/backward checks passed; tab and other remaps untested. |
| Structural insertion and rejection | Partially verified | Paragraph positions, nested formatting, link, list, table, cross-block rejection and noneditable case passed; other containers and selected/moved structures remain. |
| Save/reopen and continued editing | Partially verified | Enriched fixture semantic comparison and continued block edits passed; additional inline editing and diverse structures untested. |
| Multi-editor isolation | Partially verified | One API-driven two-editor scenario; full physical tab/menu and independent history matrix untested. |
| Performance | Partially verified | Size samples obtained; independent comparison and detailed attribution unperformed. |
| Resources | Partially verified | Selection listener disposal unit test passed; repeated editor lifecycle and heap ownership not fully tested. |
| Scoped tests and standards | Passed | Selected tests, dirty audit, application audit and tracked diff check as above. |
| External blocker | Not applicable | Remaining work is unperformed validation, not a known external blocker. |

P7-R5 document-integrity certification and P7-R6 toolbar certification remain open. Continue the unperformed selection, native input, persistence and editor isolation checks before declaring P7-R5 complete; do not automatically start P7-R6.

## P7-R5-F practical acceptance

P7-R5 can conclude for the tested editing contract described below; this is not a claim of complete browser, clipboard, HTML content-model or operating-system IME coverage. No known release-blocking corruption or cross-editor mutation remains in the exercised scenarios. The broader P7-R6 toolbar certification has not been run. Reproduce with `NV_P7_HTML=1 node scripts/p6-dropdown-workspace.mjs` in an environment allowing loopback and normally sandboxed Chromium. [Raw workspace results](html-editor-p7-r5f-workspace.json) retain three independent process runs (ascending, descending, ascending fixture order) and a final verification run. Test files are opened with workspace APIs; tab switching and menu actions described below use Chromium pointer input.

### Workspace findings

- **Clipboard, representative:** Chromium's clipboard permissions and actual Ctrl+C, Ctrl+X and Ctrl+V input copied and cut selected `alpha`, pasted plain text, undid and redid that paste, pasted an HTML `em` element, and replaced selected text with plain paste. The paragraph ID and internal link destination remained, and the resulting document was saved through Ctrl+S and reopened with matching serialization. Chromium used nonbreaking spaces and added inline styling; the checks allow those observed browser differences. Selection setup was programmatic; clipboard events were generated by Chromium keyboard input, not manually dispatched. Paste into headings, nested inline formatting and cross-editor clipboard isolation were not separately verified.
- **Composition, representative:** Chromium DevTools `Input.imeSetComposition` followed by `Input.insertText` replaced selected text and produced composition start/update/end events. One undo restored the original text and redo restored the composed character. This is browser-protocol composition, not physical operating-system IME validation. Further composition variants and editor switching during composition remain manual or untested.
- **Caret boundaries:** Pointer click followed by Ctrl+Home and Ctrl+End placed Chromium's native caret in the first and last paragraph text nodes, respectively, and the editor captured both. These ordinary actions did not produce a root-container caret. Existing programmatic root-caret recovery and stale-selection rejection remain covered; physical empty-document, between-block and deletion-created root positions were not established.
- **Pointer-driven retained editors:** The test opened two disposable HTML editor tabs through workspace APIs, switched tabs by pointer while Insert was visibly open, placed a caret in the second document, and clicked h2 through Insert → Insert Text. Only the active second document changed; clicking back restored the first editor context. A separate API-driven test rejects insertion into the inactive editor and verifies that closing it releases its selection and leaves the active editor connected. Independent saves/history under repeated physical switching, closing the active tab and delayed widgets across all switching permutations remain untested. Listener disposal has unit coverage; these bounded checks do not prove leak freedom.

### Heading routing defect corrected

The first pointer test failed with a valid caret in the second editor: the h1–h6 callbacks searched the entire document for `#editor-root` and resolved the first retained editor. The selection ownership guard prevented a wrong-document change but made the command a no-op. The callbacks now resolve the active HTML editor context in its active tab (or active floating panel), and use the existing legacy resolution for other modes. The pointer regression passes after the correction, and a focused resolver unit test covers active and mismatched HTML tabs and legacy fallback. Floating-panel behavior is unit-tested, not browser-validated.

### Performance observations

Three fresh Chromium processes used the same size fixture and synchronous endpoints as the prior P7-R5-E samples. The second process reversed size and position order; each size has three positions per process inside bold text. Ranges below are milliseconds across nine correlated observations per size. Selection capture and insertion include synchronous editor work; insertion includes transaction completion. Undo, redo and serialization are synchronous calls. These do not measure physical presentation, isolate mutation from history/layout, or measure native typing, paragraph/inline insertion or saving.

| Words | Selection capture | Heading insertion/transaction | Undo | Redo | Serialization |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1,000 | 0–0.1 | 2.7–6.0 | 2.6–4.7 | 2.5–3.7 | 0.2–0.5 |
| 5,000 | 0–0.1 | 3.1–4.3 | 2.6–3.6 | 2.5–3.0 | 0.5–1.0 |
| 20,000 | 0–0.1 | 3.6–5.7 | 2.6–5.9 | 2.5–6.0 | 2.0–7.0 |

No substantial regression is demonstrated relative to the compatible limited P7-R5-E observations, but these few runs do not establish statistical equivalence. Existing transaction authored-content checks still clone/serialize the body; no broad optimization was attempted.

### Acceptance boundary and remaining work

| Criterion | Status | Evidence or boundary |
| --- | --- | --- |
| Prior structural, stale-selection and backward-selection regressions | Passed, scoped | Retained authenticated workspace regression and selected unit tests. |
| Representative real clipboard | Passed, scoped | Copy/cut, plain and formatted paste, replacement, plain-paste history, save and reopen; additional insertion contexts untested. |
| Composition compatibility | Passed, scoped | Chromium protocol replacement and undo/redo; physical OS IME and additional variants remain manual. |
| Legitimate caret and stale rejection | Passed, scoped | Native Ctrl+Home/End capture descendant text carets; programmatic root and stale checks pass. Other physical root boundaries untested. |
| Pointer-driven multi-editor isolation | Passed, scoped | One open-menu switch and h2 action affects only active editor; independent saves/history and active-close paths remain untested. |
| Structural save/reopen | Passed, scoped | Enriched representative document and clipboard persistence; not all HTML structures or attributes. |
| Performance | Partially verified | Three independent processes, reversed ordering once; endpoints and limits above. |
| Selection resources | Partially verified | Closed editor's selection is unavailable and active editor remains connected; no complete listener/heap proof. |
| Standards and tests | Passed, scoped | Nineteen selected test files; dirty standards checker; native module manifest checker; application auditor; syntax/import checks; tracked `git diff --check`. |
| External blocker | Not applicable | No external blocker prevented the reported checks. |

The supported contract established here covers the tested local paragraph/heading splits, selected inline replacement, identity preservation in the tested fragments, rejection of cross-block and noneditable operations, retained editor ownership, native edits and representative clipboard/composition behaviors above. More general HTML, clipboard, selection and physical IME scenarios are not certified by these tests. No application-wide refactor or new dependency was introduced. The application auditor still reports 257 pre-existing oversized files. `git diff --check` covers tracked changes; untracked test and documentation artifacts were reviewed separately. P7-R5's practical development series can conclude with these explicit limitations; recommend P7-R6 for the separately deferred toolbar integration checks, without starting it automatically.

## Continuation: broader direct insertion checks

The later [direct HTML/insert sweep](nodevision-continuation-html-tests.log) passed its invoked files except for an existing form-definition test that expects an explicit POST method, while the unchanged implementation emits a form with the default GET method. This form-submission disagreement is outside the previously certified document-integrity sequence and remains unresolved; it is not evidence that clipboard or selection tests passed in a browser during this continuation. DOM-dependent poetry assertions skipped. A separate existing directory-contents test revealed loss of literal names containing slash characters; the corrected single-segment encoding and a supplementary regression now pass directly. The earlier authenticated workspace evidence above remains scoped to its original run.

## Final completion audit

See the [P7 final completion audit](nodevision-p7-final-completion-audit.md) for current direct-test results, fresh workspace blockers, the consolidated acceptance matrix and remaining certification work. Historical results above remain scoped to their original runs.

## Remediation follow-up

See [P7 final remediation and certification](nodevision-p7-final-remediation-and-certification.md) for the corrected CSV test harness, current direct-suite results, remaining failures and the browser approval blocker. Earlier results above remain historical and scoped.

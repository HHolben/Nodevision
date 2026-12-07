# R1 persistence regression gate

R1 is **open**. Passing a development-host test does not establish that the reported installation can save documents. Run the affected installation probe and verify an actual HTML modification, save and reopen before closing the regression.

## Local and CI entry points

- `npm run test:r1:preflight`: deterministic simulated metadata policies and MIDI/WAV components. This also runs in the R1 GitHub Actions workflow when its listed paths change. It does not start a persistence worker or browser.
- `npm run test:r1:component`: the same component and policy tests, isolated from worker and browser checks.
- `npm run test:r1:worker`: Linux Landlock worker, filesystem metadata, backup/recovery and independent WAV decode against the production persistence service. Requires a host capable of running the real worker, Python 3, `setfacl`, and `getfacl`.
- `npm run test:r1:browser`: authenticated production browser workflows plus the explicitly simulated WAV endpoint. Requires Chromium and the browser fixtures' dependencies. It includes a separate authenticated WAV/worker workflow. A failing case fails the group; checks continue and are not silently skipped.
- `TMPDIR=/path/to/test/filesystem npm run test:r1:filesystem`: the worker group on the selected filesystem; this creates disposable files. `TMPDIR` must be an existing directory writable by the test user. It does not prove other filesystems or SELinux configurations.
- `npm run test:r1:persistence`: all of the above groups in sequence. The independent installation health check is `npm run diagnose:persistence -- --dir /path/to/Notebook`.

For a local release candidate, run preflight, worker, browser and filesystem groups, run the installation health check in the server's launch context, inspect failures and unsupported/not-tested capabilities, then perform an actual edited HTML save and reopen. Rerun the relevant group after any change. The CI preflight is intentionally smaller than this release procedure and does not certify cross-editor or cross-installation compatibility. The coordinated runner names each group, reports a missing executable as BLOCKED, fails on any blocked or failed group, and enforces a 240-second group watchdog. A forced timeout kills the test process group on Unix; because it cannot run fixture cleanup code, its disposable temporary directory may require removal afterward.

## Execution and coverage status (2026-12-05)

| ID | Subsystem and environment | Result | Finding, correction and remaining limit |
| --- | --- | --- | --- |
| R1-META-SIM | Metadata policy, simulated OS errors | PASS, 6 tests | Same inherited label accepted; different and unreadable labels rejected; denied/unsupported enumeration and copy classified. Simulation is not real SELinux. |
| R1-WORKER | Linux host, real Landlock worker on tmpfs | PASS, 20 tests | ACL, default ACL, xattr, modes, recovery, OpenSSL symlink, metadata abort and uncertain directory-sync commit covered. Only this host and its test filesystem are established. |
| R1-INSTALL | Linux host, local ext4 Notebook directory | NOT IMPLEMENTED (capability matrix) | Worker, user xattr, creation, replacement, reopen, conflict and copy passed. No SELinux label or extended ACL was inherited. Directory-sync failure and browser dirty state are separate tests. |
| R1-HTML | Authenticated production Chromium, previous R1 run | NOT IMPLEMENTED | Full/Isolated save/reopen and injected HTTP failure preserve dirty state; complete Save As and metadata matrix remains open. |
| R1-RASTER | Authenticated production Chromium, previous R1 run | NOT IMPLEMENTED | PNG/JPEG edit, save and reopen; complete create, conflict, failure, metadata and Save As matrix remains open. |
| R1-SOURCE-SVG-CSV | Authenticated production Chromium | NOT IMPLEMENTED | Native alert blocked the old harness; captured alerts let source, SVG, CSV, Markdown and NBT conflict/copy/reload complete. SVG also passed an injected metadata failure and actual ACL/xattr/mode preservation. Creation, Ctrl+S and full per-editor matrix remain open. |
| R1-MIDI-CONFLICT | Authenticated production Chromium, previous R1 run | NOT IMPLEMENTED | Real conflict and copy; not complete MIDI creation, shortcut or failure matrix. |
| R1-MIDI-WORKSPACE | Authenticated production Chromium | PASS for the exercised workflow | The 91 checks include actual notehead selection, wrapped ranges with inferred rests, deletion/undo, toolbar Save, Ctrl+S, pending-save deduplication, a concurrent edit and revision preservation, tab switching, delayed loads and resize. Single-system/multitrack selection and the complete format matrix remain NOT IMPLEMENTED. |
| R1-WAV-BROWSER | Chromium with simulated save endpoint and generated MediaStream | PASS | Startup stream silence was distinguished from captured PCM by independently waiting for nonzero source samples. Does not verify production HTTP or physical microphone. |
| R1-WAV-PROD | Authenticated production Chromium and real worker | NOT IMPLEMENTED | Recording edit, injected save failure, dirty state, persisted stereo samples, reopen, ACL/mode/xattr and independent decode passed. Creation, Ctrl+S, Save As and production conflict remain open. |
| R1-WAV-WORKER | Linux worker plus independent Python `wave` decoder | PASS | Stereo overwrite, untouched channel, undo/redo, save/reopen and stale-revision failure validated. Not a production-browser acceptance test. |
| R1-WORLD | Authenticated production Chromium, previous R1 run | NOT IMPLEMENTED | Save, conflict, replacement and reopen; remaining matrix open. |
| R1-SELINUX | Enforcing host | BLOCKED | Execute the real-host procedure below; neither simulation nor an unenforcing host proves enforcing-policy behavior. |
| R1-AFFECTED | Reported installation | BLOCKED | Run diagnostic and actual HTML edit/save/reopen as server user; original cause remains unconfirmed. |

An earlier combined run failed the confirmed HTML conflict-reload case; its lock ordering was corrected and the targeted conflict workflow passed. The final coordinated run below passed after the conflict-reload and active-tab ownership fixes and included the graphical NBT workflow.

The [built-in graphical format inventory](r1-editor-format-inventory.md) lists every registered extension and its current evidence. Registration alone does not establish that a format is writable or that Save As is applicable. Complete production acceptance for every applicable editor and user mapping remains outstanding.

## Enforcing SELinux host procedure

From the updated checkout, as the same non-root user and in the same environment as the server:

```sh
getenforce
cd /path/to/Nodevision
npm run diagnose:persistence -- --dir "$PWD/Notebook"
npm run test:r1:preflight
npm run test:r1:worker
```

The first command must report `Enforcing` for an enforcing-host result. The diagnostic creates only disposable files and reports `PASS inherited SELinux label preserved byte-for-byte` only when a label was enumerated and matched across the replacement. `NOT TESTED` is not a pass; a failed worker or metadata operation must be investigated. If the settings backup directory is on a different filesystem, run the diagnostic there as well. The diagnostic's paths, account IDs, ACLs and working-tree names may be sensitive; review output before sharing. Do not disable SELinux or change system policy to make the probe pass.

On a host with an already-authorized disposable directory whose policy assigns a different inherited label, separately verify the mismatch is rejected and the original remains unchanged; do not relabel user documents or alter system policy. The deterministic policy and worker tests exercise a simulated mismatch and unreadable label on all hosts, but cannot substitute for that real-policy observation. More operation detail and investigation history are in [the persistence investigation](document-save-regression-investigation.md).

## Current shortcut and wrapped-score investigation

The HTML Full editor installed an editor-local hard-coded Save fallback in addition to the document Save listener. Overlapping registrations could call the editor save repeatedly without checking whether an event was already handled. Full and Isolated now use the shared `editor.save` shortcut definition and the toolbar's `saveCurrentFile` operation; repeat and pending invocations are coalesced per active editor or tab, without suppressing saves in another tab. Full HTML now identifies its revision-owning context to the shared callback, preventing the generic serialization path from bypassing conditional revision saves. The MIDI editor's redundant hard-coded Save branch was removed. Settings now stores a validated Save shortcut override in the browser profile and applies it to the existing command definition.

The original MIDI workspace fixture queried `.vf-stavenote`, which also matches rests, then added a fixed vertical offset. It now targets note identities and actual glyph bounds, scrolls a wrapped endpoint into view, and compares selection and deletion with parsed musical events. Its shift range includes inferred rests between notes, so a ten-note range can contain nineteen selected events. This explains the old count assertion; the complete workspace result is recorded separately below.

Local HTML production-browser shortcut acceptance passed on 2026-12-05: Full and Isolated, delayed target-document write, repeated keydown, runtime remapping, mode reconstruction, and two tabs. Those HTML workflow events are synthesized DOM events; the separate mapping browser fixture exercises trusted DevTools keyboard input in Monaco, profile persistence, reload and server restart. Physical hardware and the originally affected host remain **NOT IMPLEMENTED** or **BLOCKED**, respectively. The [command audit](r1-command-routing-audit.md) records the remaining contextual work. No release candidate revision is proposed while the tree and acceptance matrix are incomplete.

## Affected installation: identify running code and verify both save routes

1. As the account that starts the server, locate the process with `ps -ef | grep '[n]ode'`, select the actual Nodevision server PID, and inspect `ps -p PID -o pid,lstart,args`, `readlink /proc/PID/cwd`, and `readlink /proc/PID/exe`. In its checkout run `git rev-parse HEAD` and `git status --short`; an uncommitted tree is not identified by the commit hash alone. A long-running process can contain code loaded before a checkout change, so restart it from the inspected tree before the test and record its new start time.
2. Record `uname -a`, `findmnt -T "$PWD/Notebook" -o TARGET,SOURCE,FSTYPE,OPTIONS`, and `getenforce`, then run `npm run diagnose:persistence -- --dir "$PWD/Notebook"` from that checkout as the server account and in its normal security context. Record the complete result, including any NOT TESTED capabilities; do not change security policy or metadata settings.
3. In the browser, disable cache in developer tools and reload the application after restarting the server. To compare a representative loaded application asset with the checkout, run `sha256sum ApplicationSystem/public/KeyboardShortcuts/SaveShortcut.mjs` locally and in the authenticated browser console run `fetch('/KeyboardShortcuts/SaveShortcut.mjs', {cache:'no-store'}).then(r => r.arrayBuffer()).then(b => crypto.subtle.digest('SHA-256', b)).then(b => console.log([...new Uint8Array(b)].map(x => x.toString(16).padStart(2,'0')).join(''))`. Matching this asset alone does not prove the revision of every loaded module; use the clean reload, server restart, and checkout state together.
4. Create a disposable HTML document, add recognizable text, use the File toolbar Save command, close and reopen it, and verify its bytes/content. Edit it again, press the configured Save shortcut once, wait for completion, then close and reopen and check the new text. Observe whether multiple save requests, an in-progress failure, navigation, or lost editor state occur. Switch repeatedly between Full and Isolated HTML modes, edit and save in each, and reopen to verify the corresponding persisted content. Repeat an overwrite on an existing disposable document. Record the browser console/network evidence and whether SELinux reports `Enforcing`.
5. Report the server identity, browser asset comparison, diagnostic result, toolbar and keyboard outcomes, and reopened content. A successful local probe or browser fixture does not establish the originally reported installation's outcome. Real enforcing-policy and affected-installation checks remain **BLOCKED** until run there.

The duplicate-dispatch test was also mutation-checked in a disposable copy: removing the pending-owner guard changed the measured dispatch count from one to two and made the test fail. The baseline copy passed. A second disposable mutation marked the newest MIDI history revision saved instead of the captured revision; the MIDI save test rejected it while its baseline passed. A third mutation cleared dirty state before the save request, and the failed-save assertion rejected it with its baseline passing. The repeatable `node scripts/test-r1-mutations.mjs` now includes those three cases plus inactive-owner dispatch and lost persisted mappings in disposable copies. Duplicate listener registration, disposal and panel-switch ownership mutations remain **NOT IMPLEMENTED**.

## Previous coordinated run (2026-12-05)

`npm run test:r1:persistence` completed with exit code 0 in approximately 195 seconds of summed group durations. Environment: Linux 7.1.5+kali-amd64 x86_64, Node v24.21.0, headless Chromium 156.0.8078.47, disposable runtime and tmpfs Notebook, real Landlock worker, and SELinux `Disabled`. The policy suite ran 6 tests; the component suite ran 21 tests; shortcut/controls ran 4; and the real-worker suite ran 20. The HTML and MIDI workspace browser fixtures each recorded 91 check messages. Source/SVG/CSV/Markdown/NBT-source, graphical NBT, HTML/MIDI conflict, and Virtual World report grouped workflow checks rather than comparable individual assertion totals. The simulated WAV case remains explicitly simulated; the separate authenticated WAV case uses the real worker and independent decode.

| Gate group | Duration |
| --- | ---: |
| simulated metadata policies | 0.157 s |
| MIDI and WAV components | 0.323 s |
| shared Save shortcut and controls | 0.197 s |
| real shared persistence and isolation | 8.575 s |
| HTML full and isolated browser | 19.805 s |
| PNG and JPEG browser | 26.607 s |
| HTML and MIDI conflict browser | 11.540 s |
| source, SVG and CSV browser | 22.050 s |
| graphical NBT browser | 27.164 s |
| MIDI browser | 35.175 s |
| Virtual World browser | 31.691 s |
| WAV browser (simulated persistence) | 7.766 s |
| WAV authenticated production browser | 3.629 s |

This earlier gate established only its listed automated cases on this host. Its mapping test was runtime-only; later results are recorded separately below. Broader registered-format and cross-editor command acceptance, affected-installation verification, and real SELinux-enforcing behavior remain outstanding. The working tree is not a release revision, and no release candidate is proposed.

## Qualification checklist

- **Completed for the covered cases:** real Linux worker tests, full/isolated HTML and MIDI workspace flows, persisted browser-profile Save mapping through application reload and server restart, trusted DevTools input in Monaco, simulated and authenticated real-worker GOX, real terrain workflows, and the repeatable disposable mutation checks. The results record also covers the newer text/XML production case.
- **Remaining implementation and automated coverage:** the format-by-format matrix and serialization coverage are incomplete; command ownership, toolbar equivalence, mapping conflicts, repeat, disposal and panel switching have not been exhaustively established across editors. Only the Save preference is user-editable here. The mapping conflict list cannot rule out every browser, operating-system, extension or editor-local shortcut. Mutation checks for duplicate listener installation, disposal and panel switching remain unimplemented.
- **Remaining manual verification:** identify the actual server checkout and browser assets, run the diagnostic in the real launch context, and test toolbar and shortcut saves, Full/Isolated switching, and persisted bytes on the reported installation. A real enforcing-SELinux host and inherited label check are outstanding. The originally reported metadata error's cause remains unconfirmed.
- **Confirmed defects addressed:** duplicate and misrouted HTML/MIDI Save, Monaco's fixed shortcut and local interception, GOX and terrain's fixed shortcut, HTML fallback formatting consuming an Alt-modified shortcut, and GOX unconditional overwrites of externally changed files. See the [command audit](r1-command-routing-audit.md) for details and limitations.
- **Accepted pre-existing limitations for this report:** deterministic CI is a subset of host-dependent browser/worker acceptance; additional GOX and WAV fixtures simulate persistence although each also has a real-worker case; profile-local settings are not cross-profile or cross-origin synchronization; unverified formats and unsupported/unknown operations are not certified.
- **Candidate qualification:** no immutable candidate revision can be proposed from this dirty working tree. A reviewable revision containing the intended changes, successful applicable automated tests, and the remaining scope decisions are needed before proposing a candidate for installation testing. Final R1 closure additionally requires all mandatory acceptance coverage and actual installation/enforcing-host verification. A candidate, if later proposed, would not itself be final release approval. No release, commit, tag or push was created.


## Expanded coordinated verification (2026-12-05)

The initial expanded gate completed with exit 0 across 16 groups in 254.787 seconds of summed group durations. It preceded the final developer-tools shortcut reservation and runner mutation/watchdog additions. The final `npm run test:r1:persistence` rerun used fresh disposable workspaces and browser profiles and completed with exit 0 across 17 groups in 323.387 seconds of summed group durations. Both used the same host, not independent operating systems or installations.

Environment: base Git revision `cfa2c452e5e6f126ac5ffae77e5c6cf4932d3517`, **dirty working tree with 88 changed/untracked status entries** at report time, Linux 7.1.5+kali-amd64 x86_64, Node v24.21.0, Chromium 156.0.8078.47, checkout filesystem reported as ext2/ext3 by `stat -f`, disposable fixtures on tmpfs, real Landlock worker, and SELinux `Disabled`. The dirty tree includes unrelated existing work; this revision alone does not identify the tested source. Real enforcing-policy behavior is BLOCKED pending host verification.

The final run passed 6 simulated policy tests, 21 MIDI/WAV component tests, 8 shortcut/control/HTML component tests and 20 real-worker tests. The additional mutation group passed three baseline copies and detected five deliberately defective copies: duplicate pending Save, inactive-owner Save, lost mapping persistence, marking a newer MIDI revision clean and marking MIDI clean before a failed write. Twelve browser groups passed; their check counts are not uniformly comparable. GOX reported 239 simulated-persistence checks, and terrain reported 37 browser checks using real persistence. The mapping group exercised invalid and conflicting input, failed settings writes, reload, process restart, restoration, and a trusted DevTools source-editor key event. The HTML browser fixture uses synthesized events. Neither is a physical-keyboard or affected-installation acceptance test.

| Final gate group | Duration |
| --- | ---: |
| disposable mutation checks | 2.494 s |
| simulated metadata policies | 0.184 s |
| MIDI and WAV components | 0.356 s |
| shared Save shortcut and controls | 0.332 s |
| real shared persistence and isolation | 11.311 s |
| HTML full and isolated browser | 25.150 s |
| persisted Control Mappings browser | 23.828 s |
| PNG and JPEG browser | 32.054 s |
| HTML and MIDI conflict browser | 18.730 s |
| source, SVG and CSV browser | 37.682 s |
| graphical NBT browser | 32.381 s |
| MIDI browser | 60.211 s |
| Virtual World browser | 39.525 s |
| WAV browser (simulated persistence) | 8.648 s |
| WAV authenticated production browser | 4.023 s |
| GOX browser (simulated persistence) | 21.751 s |
| terrain map production persistence browser | 4.727 s |

A passing gate applies only to the listed cases. The [format inventory](r1-editor-format-inventory.md) and [command audit](r1-command-routing-audit.md) record the substantial remaining coverage. No candidate or final release is certified.

The later isolated R1 continuation, including its exact source hashes, current real-worker evidence, blocked enforcing-SELinux check and outstanding unconditional editor writes, is recorded in [R1 regression results](nodevision-regression-results.md) and the [editor inventory](r1-editor-format-inventory.md). For the affected installation, retain `npm run diagnose:persistence -- --dir "$PWD/Notebook"`; physical Ctrl+S, toolbar Save, edited save-and-reopen, and enforcing-SELinux behavior still require actual installation evidence.

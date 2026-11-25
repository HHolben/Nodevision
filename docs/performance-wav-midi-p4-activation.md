# P4: WAV and MIDI retained-panel activation

## Executive summary

The measured WAV viewer-to-editor tab path called the toolbar update three times: the graphical host's activation from the tab-context bridge, the bridge's own generic update, and the panel lifecycle's host activation. The first two restore the same WAV graphical file context. The tab bridge now delegates WAV context restoration to the existing host and returns when that succeeds. The lifecycle hook remains in place. In a comparable disposable-workspace run, the measured WAV editor path made two updates in all ten Layers-closed and ten Layers-open switches, versus three before; correct active file/mode, visible tab, retained canvas and no JavaScript WAV/MIDI refetch were checked. This is deliberately limited to WAV; other graphical editors, including MIDI, retain their existing paths.

A whitespace-sensitive toolbar test was corrected without changing toolbar behavior. The shared Layers panel was opened through MIDI's existing `midiViewLayers` action and observed during switches. Its provider-specific costs and a complete matrix of Layers contexts remain unmeasured; its changes were not optimized. No cross-panel cache, audio change or new dependency was introduced.

## Measurement and limits

Measurements used a disposable Nodevision workspace and notebook, Linux x86-64 KVM, Intel i3-1315U, Node 24.21.0 and headless Chromium 156.0.8078.47 with normal browser sandbox. The listener required approved elevated loopback access. WAV fixture is 100,000 frames, stereo 16-bit PCM/48 kHz; MIDI is 100 notes. Each process opened retained WAV viewer/editor and MIDI viewer/editor tabs in the same workspace cell. Ten fixed-order cycles clicked each tab with `HTMLElement.click()`; this runs the actual registered tab click handler but is synthetic and does not generate the complete physical pointer/mouse sequence. Each time is from the click call through two animation-frame callbacks; separate synchronous click-handler elapsed times are in the data. It is not a physical presentation timestamp, input-to-edit completion, or proof of all background work finishing. The same endpoint is used for WAV and MIDI.

The diagnostic server wraps the existing exported toolbar update and waveform functions in responses only, recording call stacks and synchronous elapsed time; browser `fetch` is observed for WAV/MIDI URLs. Instrumentation overhead, including stack collection, is not calibrated. The active Layers panel is opened using MIDI's real action and observed with a DOM MutationObserver. `Layers open` follows `Layers closed` within each run and changes layout; this is not a randomized independent comparison. The single baseline and single after process experienced large unexplained timing variation, particularly with Layers open. Aggregate timings, including separate function and click intervals, overlap and must not be summed. No detailed browser layout/style trace, per-provider duration, physical interaction latency or Long Task breakdown was captured. [Raw observations](performance-wav-midi-p4-measurements.json) include the stacks and individual samples.

## Before and after

All times milliseconds, n=10 correlated switches per cell, min / median / max. Nearest-rank p95 at n=10 is the maximum. Results represent click-to-second-frame callback, not user-action-to-successful-edit.

| Layers | Target | Baseline | After | Toolbar calls per activation, before → after |
| --- | --- | --- | --- | --- |
| Closed | WAV viewer | 299.2 / 388.4 / 541.9 | 298.6 / 357.6 / 497.4 | 2 → 2 |
| Closed | WAV editor | 815.0 / 955.3 / 1264.1 | 507.8 / 621.8 / 829.0 | 3 → 2 |
| Closed | MIDI viewer | 45.5 / 71.0 / 92.6 | 46.9 / 69.5 / 122.8 | 1 → 1 |
| Closed | MIDI editor | 60.7 / 78.5 / 128.2 | 49.7 / 79.1 / 132.2 | 1 → 1 |
| Open | WAV viewer | 365.7 / 538.2 / 768.3 | 271.9 / 307.5 / 441.9 | 2 → 2 |
| Open | WAV editor | 884.9 / 1324.2 / 1663.7 | 483.4 / 553.9 / 752.7 | 3 → 2 |
| Open | MIDI viewer | 54.6 / 82.7 / 138.7 | 40.3 / 51.3 / 105.5 | 1 → 1 |
| Open | MIDI editor | 52.0 / 88.8 / 139.2 | 30.9 / 63.2 / 99.0 | 1 → 1 |

Median measured synchronous toolbar time for WAV editor was 919.1 → 588.7 ms closed and 1239.6 → 505.3 ms open; MIDI editor was 37.0 → 38.6 ms closed and 45.4 → 31.1 ms open. The open-condition shift is also visible for unchanged WAV viewer and MIDI paths, so it cannot all be attributed to the code change. Instrumentation and environment differ substantially from P2/P3; do not compare these timings directly with prior RAF or dispatch boundaries. Some MIDI cases have slower maximum or median after; the single-process design cannot establish a regression or absence of one. Count reduction and causal stacks are more robust evidence than these wall-clock estimates.

The benchmark saw no JavaScript WAV/MIDI fetches on the measured retained switches and preserved the same canvas or SVG element. Four waveform reductions occurred across the ten closed WAV editor switches in each variant, associated with changes in effective viewport dimensions; none occurred during the open WAV editor switches. The probe did not instrument MIDI parse, playback engine construction or every rendering request, so it cannot establish that none occurred. The existing P3 canvas sizing and reduction caches are unchanged.

## Activation sequence and cause

`panelTabs.activatePanelTab` deactivates the prior content, changes visibility, calls `panelTabContext.applyPanelTabContext`, redraws tab metadata, registers and activates the selected content lifecycle, then dispatches activation callbacks. For a WAV editor, the baseline stack records:

1. `applyGraphicalEditorContext` calls `__nvActivateGraphicalEditorHost`, which restores graphical mode, selected file, editor path and action handler and rebuilds the toolbar.
2. The bridge writes the same generic mode and file identity and calls `updateToolbarState` a second time.
3. The content lifecycle invokes `activateGraphicalEditorHost` again and performs the third update. This also preserves lifecycle work, including live content provider registration.

The WAV branch now passes `fromTabContext: true` to the host and returns on successful host activation, preserving the bridge's fallback when there is no suitable host. It avoids the bridge's duplicate context update and avoids the extra nested active-panel notification from that host call; the normal bridge and lifecycle notifications remain. In the measured WAV switches, `activePanelChanged` notifications fell from three to two. The lifecycle update remains; whether it can be removed safely under all capability, selection, and active-context changes needs separate evidence. The change does not use file identity as a global toolbar equivalence test, and does not suppress other editor updates.

The measured WAV-viewer path still invoked two toolbar updates; MIDI viewer and editor each invoked one in this scenario. P2's MIDI viewer path showed two under a different scenario and boundary. Calls and their initiating contexts must be compared per transition; this run does not justify a universal deduplication mechanism.

## Layers and rendering

The earlier P2 attempt looked for `View Layers` in a generic WAV context. `viewToolbar.json` restricts its MIDI action to `MIDIediting`; WAV's generic `GraphicalEditing` mode does not provide that MIDI entry. The supported MIDI action creates or uses a second workspace cell through `MidiEditorTracks.openMidiLayers`; this benchmark activated MIDI first and called the action. The Layers panel appeared with MIDI rows. It remained present while the active tab alternated among the formats. MutationObserver reported 40 callback batches for the 40 open-condition activations in each process. A mutation batch is not a provider-attachment count or a full-panel rebuild count. The scenario alternates providers and layouts; it does not isolate closed versus empty, same WAV, other WAV, MIDI, SVG or HTML providers, or hidden panel costs. Provider discovery, attach/dispose, row and property-control timings were not measured, so no Layers optimization was made. Existing independent MIDI Layers and WAV/CSV suites exercise ownership and controls.

The timing probes show substantial synchronous toolbar work for the tested WAV context, and some waveform reductions on initial dimension changes. They do not distinguish JavaScript, style, forced layout, paint or drawing costs. Neither a full trace nor docking/resize test was included in this benchmark. P3's hidden-to-visible behavior is covered by the WAV browser regression.

## Regression and reproducibility

- `node --import ./scripts/register-browser-test-imports.mjs --test ApplicationSystem/public/PanelInstances/Common/Waveform/**/*.test.mjs ApplicationSystem/public/PanelInstances/Common/Waveform/*.test.mjs ApplicationSystem/public/PanelInstances/Common/Layers/*.test.mjs ApplicationSystem/public/PanelInstances/ModuleMapLoader.test.mjs ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/*.test.mjs ApplicationSystem/public/utils/midiFileLoading.test.mjs ApplicationSystem/public/panels/panelTabContextRegression.test.mjs ApplicationSystem/public/panels/panelTabsLifecycle.test.mjs ApplicationSystem/public/panels/toolbarConditions.test.mjs`: **34 test files passed**.
- `node scripts/test-wav-w4a-browser.mjs`: **75 checks passed**, including WAV Layers, transformations, disposal, hidden-to-visible rendering and scientific CSV. Playback was muted; audible output was not verified.
- Existing `test-midi-workspace.mjs` and `test-midi-layers.mjs`, run as temporary copies with their hardcoded `--no-sandbox` removed and repository import paths redirected: **80 and 33 checks passed** respectively.
- A subsequent workspace run verified WAV Layers transformation and zoom controls, MIDI Layers track selection, switching between independent WAV editors, closing an inactive WAV editor and closing an active MIDI editor. Its additional MIDI-to-WAV transition invoked three toolbar updates, so the two-update assertion is deliberately limited to the measured viewer-to-editor path.
- The former toolbar test failure expected literal indentation before `refreshPrebuiltDropdownForAnchor`. The corrected assertion allows whitespace and still requires the guard as the first statement in `showToolbarDropdown`. This is a structure test, not a replacement for behavioral dropdown testing.
- `node scripts/p4-activation-workspace.mjs` repeats the disposable workspace probe with the current source. It requires loopback permission and a functioning normal Chromium sandbox. The before data was captured before the change. The script's assertions verify the WAV call count, file/mode, visibility and retained graphics; the exact two-call assertion applies to its viewer-to-WAV-editor cycle and not to every possible preceding editor context.

## Scope, standards and remaining work

Changed application source: `ApplicationSystem/public/panels/panelTabContext.mjs` (142 nonblank, noncomment lines, below 200). The existing toolbar test was changed; new diagnostics are `scripts/p4-activation-workspace.mjs` and `scripts/p4-activation-case.mjs`. This report and its measurement JSON were added. Existing unrelated work remains in the worktree. `git diff --check` passed. No commit was made.

This investigation does not complete the requested physical user-action-to-first-interaction measurements, large-fixture matrix, cross-editor timing, detailed Layers lifecycle timing, layout trace, or exhaustive active/inactive-close and docking coverage. The initial optimization is therefore supported by invocation counts and tested behavior in the exercised paths, not a claim that P4's entire benchmark matrix is complete.

For P5, first profile the remaining lifecycle toolbar update and capture representative physical pointer/keyboard interaction, Layers-provider timings and layout trace across WAV and MIDI. P2/P3 did establish repeated source retrieval/decoding on new panel creation, but P4 concerns retained activation and does not quantify how much a version-aware immutable source cache would improve the user's actual workload. Do not implement that cache until version identity, invalidation, ownership and measured benefit are established.

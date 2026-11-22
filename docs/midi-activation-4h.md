# MIDI panel activation investigation (Phase 4H)

## Reproduction and cause

The full application was started against a disposable runtime, logged in normally, and exercised through real Chromium input events in a workspace with four loaded MIDI tabs, a File Manager tab, text and HTML editors, an image viewer, and a separate virtual-keyboard panel. On this machine, selecting an already-loaded MIDI tab took 1.2–1.4 seconds in the baseline; the several-second stall reported on the user's machine was not reproduced. Initial loading is a separate operation: in the repeat run opening the 100, 1,000, 10,000 and 50,000-note fixtures took approximately 1,959, 725, 900 and 1,210 ms respectively. The first measurement also includes first-editor setup; these are single observations, not comparable startup benchmarks.

The measured click path was document click capture → `activatePanelCell` → `activatePanelTab` → `applyPanelTabContext` → graphical host and MIDI activation → toolbar publication and `activePanelChanged` listeners. The tab click handler then activated the requested tab again. Capture activated the previously selected tab first, and clicking content in an already-active panel also reactivated it. MIDI tab context briefly switched to generic graphical mode after host activation, requiring another mode update. An active-panel listener also forced a full toolbar rebuild for unchanged hyperlink state. Baseline MIDI tab clicks produced eight toolbar rebuilds; already-active content produced four, and returning from a separate panel produced five or six. Individual rebuilds were typically around 180–250 ms in the baseline traces; stage timings are inclusive and must not be added together.

The trace and score instrumentation did not show MIDI file fetch, parsing, index construction, notation reconstruction, VexFlow formatting, or SVG remount on ordinary reactivation. The existing score DOM survived. The delay was principally synchronous shared workspace and toolbar work, not MIDI document reconstruction. Five unchanged resize events did remount visible SVG systems in the baseline; this was a separate avoidable path. No activation-triggered workspace reconstruction was observed. The trace includes browser layout and paint, but does not establish that every layout event was caused by MIDI, or fully characterize every possible observer or playback callback.

The fix routes tab clicks directly to the tab handler, skips redundant activation of an already-active MIDI editor, preserves MIDI mode when applying tab context, publishes hyperlink toolbar state only when its values change, and avoids score remounts when viewport dimensions are unchanged. A changed width still recalculates layout, including after an inactive editor becomes visible. Existing editor instances, documents, and SVG nodes are retained. No arbitrary timeout is used.

## Measurements

These are wall-clock times for Chromium DevTools Protocol mouse move, press and release dispatch, including CDP overhead. MIDI samples are pooled across the four fixture sizes in one browser; they are correlated, and the baseline has only eight trials per size. The p95 uses nearest rank. The two after runs use 20 trials per size each. The test includes optional instrumentation and stack capture, so its results are not a guarantee for other hardware or a direct measurement of the physical display.

| Interaction | Baseline median / p95 / max (ms) | After median / p95 / max (ms) | Repeat median / p95 / max (ms) |
| --- | --- | --- | --- |
| Select MIDI tab | 1221.8 / 1308.3 / 1364.5 | 48.2 / 61.5 / 77.0 | 51.0 / 73.5 / 92.5 |
| Click already-active MIDI content | 612.5 / 704.4 / 898.9 | 22.1 / 25.2 / 30.5 | 22.0 / 28.5 / 38.4 |
| Return from separate panel by clicking MIDI content | 822.4 / 866.7 / 973.9 | 39.0 / 49.0 / 56.4 | 40.1 / 56.9 / 69.7 |

The repeat run's tab medians for 100 / 1,000 / 10,000 / 50,000 notes were 52.9 / 50.7 / 49.7 / 51.2 ms. Measured MIDI dispatch samples stayed below 100 ms in both after runs, but these results do not prove the target on the user's system or for frame presentation. The first and last five 50,000-note tab selections had medians of 51.3 and 52.0 ms in the repeat run; 20 cycles cannot prove long-session behavior. After the fix, MIDI tab selection caused one toolbar rebuild, clicking already-active content caused none, and return from a separate panel caused at most one. No MIDI refetch, score reconstruction or SVG replacement occurred in those samples.

The repeat run's median activation dispatch for the text, HTML and image tabs was 846.6, 166.5 and 628.3 ms respectively, with five, two and three toolbar rebuilds. Those remaining shared editor costs need separate investigation. Five unchanged resize events after size convergence took 7.4 ms in the after run, retained SVG, and produced no score layout or visible-system mount; the original baseline recorded five mounts and about 190 ms (its first resize also converged width).

In one separately captured, instrumented 1,000-note MIDI tab trace, pointerdown to click-handler completion was about 46 ms; the first Chrome `AnimationFrame::Presentation` event after that completion was about 70 ms after pointerdown, and the second animation-frame callback mark was about 78.5 ms. In that interval the trace contained four Layout events totaling about 11.2 ms, ten UpdateLayoutTree events totaling about 10.6 ms, and 30 Paint events totaling about 9.5 ms. These event durations may nest or include other work. A compositor presentation event is not proof that the resulting updated pixels were presented; animation-frame callbacks are also proxies, not display confirmation. The repeat run still observed a few MIDI long tasks above 50 ms, while text and image activations produced much longer ones. Trace capture adds overhead.

Raw samples: [baseline](midi-activation-4h-baseline.json), [after](midi-activation-4h-after.json), [repeat](midi-activation-4h-repeat.json), [traced sample](midi-activation-4h-traced.json), and [Chrome trace](midi-activation-4h-trace.json.gz). The benchmark can be rerun with `NV_MIDI_ACTIVATION_TRIALS=20 node scripts/benchmark-midi-activation.mjs`; `NV_MIDI_ACTIVATION_BASELINE=1` serves temporary versions with the activation and resize fixes reversed. `NV_MIDI_ACTIVATION_TRACE=/tmp/midi-trace.json.gz` additionally captures a Chrome trace. Baseline emulation is for comparative diagnosis, not a historical checkout. Fixtures are synthetic; no real-world file or physical-display measurements were available.

## Diagnostics on the affected machine

In the normal Nodevision application, open the developer tools Performance panel, enable screenshots, and start recording. After the MIDI file has loaded, click another panel, then click the MIDI tab or content and stop recording after it responds. Record the browser version, OS, MIDI file size, panel arrangement, and whether the click is on a tab or content. To capture correlated application stages, enter the following in the console before recording:

```js
window.__nvMidiActivationProfile = { enabled: true, captureStacks: true, records: [] };
```

Each panel pointerdown gets a unique ID and performance mark; the records report inclusive activation and toolbar durations under that ID. Export the Performance trace and copy the records using `copy(JSON.stringify(window.__nvMidiActivationProfile.records))`. Disable it afterward with `window.__nvMidiActivationProfile.enabled = false`. The performance trace is needed to inspect browser layout, paint, long tasks and presentation; application records alone do not prove when pixels appear.

## Verification and remaining work

The MIDI model and score layout tests, panel lifecycle/context tests, toolbar tests, browser and full-application suites were run. The workspace regression checks MIDI mode, dirty state, reuse of the same SVG, repeated tab activation, unchanged and changed sizes, hidden-editor resize, and stateful editing. An isolated stress run passed 94 checks, including 100 edits, undo/redo and 12 open/close cycles. The monitored window and document listener counts were unchanged; heap snapshots were captured, but their retained objects were not independently analyzed, so this is not proof of absence of leaks. The first concurrent stress attempt hit an intermittent Recents test race before snapshot capture; the test now imports its module before clicking and reports evaluation failures during snapshot waits. These tests supplement rather than replace the latency measurements above.

This phase does not solve slow text/image activation, establish performance for the affected desktop, or validate every browser/GPU combination. The score remains virtualized and still requires appropriate layout work after a real width change. More exhaustive real-file, playback, display-presentation and long-session profiling should be done in the user's environment if its delay persists.

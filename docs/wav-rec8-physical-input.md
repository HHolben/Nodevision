# WAV-REC.8 / INST-0.13 physical input checkpoint

The ordinary WAV editor's Record Signal toolbar records the virtual generator and simulated scope directly. It imports a WAV explicitly exported from the separate instrumentation application; it cannot enumerate or capture protected physical inputs. The protected application's input list is now backed by a provider-scoped, inventory-authorized DMS catalog and shares the recording selection model. Inventory authority does not grant browser permission or acquisition. Endpoint or selected capability/channel changes invalidate pending microphone work, including a stopped segment awaiting Apply. Simulation remains usable without physical permissions.

The protected microphone path has explicit enrollment, endpoint selection, per-operation review, bounded acquisition, track and graph settings, preview, stop, discard, apply, private save/reopen and explicit export. The browser track's reported channel count is checked against the request. The worklet now receives a discrete maximum-channel connection so it can check the graph's incoming channel count without forcing that count; mismatches are rejected. This cannot prove that an upstream browser component did not transform the endpoint audio. A stereo source can be averaged or the first or second input channel selected for one WAV channel, only with explicit selection and review. Both operations capture and authorize both stereo input channels; neither is native mono, and selection does not average. Input from more than two channels is not implemented. Actual hardware and native mono are unverified.

After Apply, the protected application can explicitly export microphone metadata for the exact WAV revision, including the input label, reviewed channel conversion, requested and reported settings, frame count and placement. Its SHA-256 binds it to that WAV; the user must save or export the exact matching WAV and keep the files together. The in-memory association covers three recent revisions and is lost when the protected document closes; a matching exported file can be explicitly reattached after reopening. The ordinary editor can select the matching microphone metadata before importing the WAV, export a destination-bound manifest, and explicitly reattach that destination manifest after reopening. Neither manifest authenticates its contents or forms a complete edit history; sharing it also shares the input label.

Five sequential four-second fake stereo captures before the worklet topology change, and three afterward, reached their 192,000-frame limits, but each contained simultaneous exact-zero runs, including one at approximately 2.72 seconds before the change. This synthetic signal should not contain long silence. The pipeline's sequence and Web Audio frame checks did not detect these intervals because zeros were delivered as samples. Earlier tracing observed browser sink underruns near some zero runs, but the precise causes and physical implications are unproven. Logs and exact reproduction are in the [development queue](nodevision-autonomous-development-queue.md); no continuity guarantee is claimed.

The simulated scope and fake Tek read-only query path retain calibration, timing, source channel and raw-code records; voltage scaling and resampling require explicit choices. Matching time values do not establish synchronized acquisition. Explicit WAV and manifest export/import have passed fake-device save/reopen tests. The DPO2004B remains a candidate until the actual identity and transport are confirmed. No physical scope broker or production physical endpoint is enabled.

## Before any physical acceptance

1. Complete and independently review a physical-capable trusted broker and launcher, including bounded, cancellable device access and revocation. A status-only IPC service or the existing same-user simulation launcher is insufficient. Preserve the explicit user release of samples.
2. An administrator must establish and verify immutable executable provenance and a distinct protected identity, filesystem and private storage, process and authenticated IPC isolation, and a separate trusted graphical, portal and audio session. Review target Fedora/SELinux behavior, device-specific permissions, updates, rollback and cross-identity negative tests. The detailed checklist is in [instrumentation release installation](instrumentation-release-installation.md); no package or service was installed in this work.
3. Confirm the actual microphone endpoint and channel behavior, and independently identify the scope model, installed interface and supported read-only protocol. Establish device-specific permissions for the protected identity only. Obtain Henry's explicit authorization and participation; do not run unattended hardware tests.

There is currently **no physical activation or acceptance command**. Do not use simulation flags or test launchers as a substitute for those prerequisites.

## First supervised acceptance, once the gates exist

For a microphone, open the verified protected application, explicitly enroll discovery and grant the browser request, select the exact endpoint and channels, review the requested and actual rate, channel topology and processing settings, then make a short known-signal recording. Stop it and confirm track and graph cleanup. Apply, save and reopen; explicitly export a copy and independently decode frame count, rate, channel order and representative samples. Revoke access, confirm release, and check that another acquisition requires fresh review. Compare the recording with the known source and inspect for discontinuities; silence alone is not proof of an error.

For a scope, first verify the actual identity and documented protocol/transport, then use the approved protected read-only adapter and its separate connection, inspection and acquisition grants. Configure the instrument manually as the accepted adapter requires, acquire a short known waveform and compare channel, time origin, sample interval, calibrated voltage and raw values with both the display and an independent reference. For multichannel, require evidence of one shared acquisition rather than matching timestamps. Explicitly choose voltage full scale and any resampling, apply, save/reopen, export the WAV and matching acquisition record and manifest, and independently inspect samples and metadata. Stop on model, transport, calibration, timing or cleanup uncertainty.

## Disposable verification commands

Run from the repository root with Node, Chromium and Python available:

```sh
NODEVISION_TEST_PACKAGED=1 node scripts/test-protected-microphone-ui.mjs
NODEVISION_TEST_PACKAGED=1 NODEVISION_UI_TEST_MIXDOWN=1 NODEVISION_UI_TEST_SPECTRAL_DIAGNOSTICS=1 node scripts/test-protected-microphone-ui.mjs
NODEVISION_TEST_PACKAGED=1 NODEVISION_UI_TEST_SELECT_CHANNEL=right node scripts/test-protected-microphone-ui.mjs
NODEVISION_TEST_FAKE_FRAMES=4800 NODEVISION_TEST_GENERATED_FRAMES=4800 node scripts/test-protected-instrumentation.mjs
NV_WAV_REC7_DYNAMIC_TEST=1 node scripts/test-inst012-microphone-handoff.mjs
node scripts/test-inst012-protected-handoff.mjs
```

These commands use generated or fake media, fake transports and disposable profiles. They do not qualify hardware, audible playback, or the target deployment.

# Browser regression commands for a supported host

**INST-0.15 update:** The simulation launcher still uses its original bootstrap; a separate physical-candidate launcher now uses a private-file bootstrap. Only a browser stand-in has exercised that physical bootstrap. Include the following supported-host test and treat failure or omission as a blocker:

```sh
node --test --test-name-pattern='private bootstrap reaches' ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.test.mjs
```

The older physical-launcher status statements below describe INST-0.14; see [the current candidate guide](inst-015-physical-deployment.md).

These are fake-media and simulated-instrument checks from a reviewed development checkout with its Node dependencies installed. They build disposable simulation releases; they do not accept a physical deployment. Use a supported Chromium installation and a functioning graphical or headless browser environment. Disconnect physical instruments and do not grant these tests physical-device permissions. Run sequentially and retain each exit status and log; a timeout, launch error or omitted test is not a pass.

```sh
NODEVISION_TEST_PACKAGED=1 NODEVISION_TEST_FAKE_USB_OS_WORKER=1 node scripts/test-protected-recording-ui.mjs
NODEVISION_TEST_PACKAGED=1 NODEVISION_UI_TEST_SECONDS=1 node scripts/test-protected-microphone-ui.mjs
NODEVISION_TEST_PACKAGED=1 NODEVISION_UI_TEST_RATE=44100 NODEVISION_UI_TEST_CAPACITY=1 node scripts/test-protected-microphone-ui.mjs
NODEVISION_TEST_PACKAGED=1 NODEVISION_UI_TEST_MIXDOWN=1 node scripts/test-protected-microphone-ui.mjs
node scripts/test-installed-simulated-worker.mjs
node --test ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.test.mjs
```

For a continuity investigation with generated audio, separately repeat the following sequentially and retain the full logs:

```sh
NODEVISION_TEST_PACKAGED=1 NODEVISION_UI_TEST_SECONDS=4 NODEVISION_UI_TEST_CAPACITY=1 NODEVISION_UI_TEST_LONG_SOURCE=1 NODEVISION_UI_TEST_SPECTRAL_DIAGNOSTICS=1 NODEVISION_UI_TEST_ZERO_PROBE=1 NODEVISION_UI_TEST_TIMING_PROBE=1 node scripts/test-protected-microphone-ui.mjs
```

The launcher test must verify that Chromium reaches the protected loopback application under the existing fetch-metadata policy and that shutdown removes its profile. A proposed private-file bootstrap was not retained because actual Chromium navigation could not be tested here; the current simulation launcher still puts a one-use launch URL in Chromium's arguments. A physical launcher needs a reviewed solution that protects its credential without weakening origin checks. The observer summarizes generated batches and does not establish physical continuity. Previous fake runs had unexpected zero intervals; a successful frame count alone does not resolve that observation. Review actual track settings, channel selection, Apply/Discard, save/reopen and cleanup in the logs. Some tests require local process, worker and socket access; use a host that permits them. The INST-0.14 development environment could not connect to Chromium's debugging endpoint, and an independent blank-page check also stalled. No browser result from that environment is counted as passing for this checkpoint.

These test scripts are in the source checkout, not the staged runtime release. The Fedora package remains simulation-only. Physical acceptance requires the separate implementation, deployment review and supervised procedure in [deployment preparation](inst-014-deployment-candidate.md).

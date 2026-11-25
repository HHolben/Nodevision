# Phase W4-A WAV validation

## Baseline and environment

Before W4-A changes, the Phase W2 core, W3 decoder, preview, replacement and ModuleMapLoader Node test files passed (5 files, 0 failures). Relevant shared HTML/SVG Layers context tests also pass after the changes. No dedicated pre-existing WAV browser integration runner was found.

In the managed execution sandbox, Chromium 156 was present but exited before loading a page: Crashpad `setsockopt: Operation not permitted`. A separate Node loopback listener failed with `listen EPERM` on 127.0.0.1, so the existing browser runner could not start a local server either. Running outside that execution sandbox allowed Chromium to start with its normal browser sandbox enabled and allowed a loopback server. No system settings or browser sandbox protections were disabled. The first browser-harness seek test failed because the harness server omitted HTTP byte-range support; adding support corrected the test server. The first playback attempt was blocked by autoplay policy; the harness uses a DevTools simulated user gesture, not an autoplay-policy bypass.

## Reproducible browser test

Run `node scripts/test-wav-w4a-browser.mjs` from the repository root on a system with Chromium and loopback access. Set `CHROMIUM` to the browser executable if necessary. It launches headless Chromium with its browser sandbox intact, starts a loopback server and ephemeral Chromium profile, dynamically generates test inputs using `scripts/wav-w4a-fixtures.mjs`, and disposes the server/profile afterward. The harness serves actual application modules and uses an in-memory stand-in for `/Notebook` and `/api/save`; it does not exercise the complete application startup, its real save server, panel manager or actual user documents. The generated fixtures include mono 440 Hz, stereo 440/880 Hz, four channels, a seven-sample signal, positive and near-end negative transients, 100k/1m/5m mono and stereo data, malformed data and non-WAV data with a WAV name. No binaries are added to the repository.

The browser test passed for WAV editor and viewer preview, channel selection, static playback labeling, waveform canvas changes, independent HTML audio controls, muted playback start/pause/seek/duration/completion, playback after selection and replacement, supported replacement and invalid replacement rejection through the in-memory save path, short and invalid WAVs, multichannel viewer, delayed-load switching, closing while loading, reopening, independent viewers, and audio/preview disposal. It checked min/max transient retention using the shared reducer in the browser; it did not establish visual pixel accuracy for all transients. It also generated a WebM recording from a synthetic Web Audio oscillator and verified the non-WAV editor/viewer preview path and audio controls by mounting those modules directly. WebM's file association and real microphone recording were not tested; mapped AIFF/FLAC/MP3/OGG/Opus behavior and non-WAV replacement remain source-inspection only.

Chromium test playback was muted. Actual audible sound, hardware audio output, full-workspace activation, real save endpoint behavior, repeated tab switching, physical microphone recording, all viewer controls individually, automatic panel resizing, and all format-specific viewers remain unverified. The current canvases calculate width at initialization and do not install a resize observer. Canvas drawing and reduction are synchronous; changing a viewer control reruns reduction across the visible data. The channel selector is only a display choice: the native WAV decoder has no Layers/MIDI/output-routing dependency, and does not attach presentation state to samples. It should not be treated as a future one-to-one layer model.

## Lifecycle corrections

The WAV editor now returns the graphical editor host's cleanup callback, and the audio viewer installs its existing `_dispose` callback. They dispose the preview and pause and detach the audio element when closed or replaced. The editor avoids reloading audio after an asynchronous save completes after disposal, relinquishes an active recording stream, and prevents its recording stop handler from saving after disposal. The global save hook is cleared only if it still belongs to the closing editor. The existing preview revision and abort checks reject stale WAV loads. This does not retrofit the old non-WAV Web Audio preview path with cancellation; a detached non-WAV preview may still finish its asynchronous work.

## Observed browser timings

One headless run on this machine, elapsed from mounting the viewer to its ready status, including HTTP transfer, decode, reduction and drawing, was approximately: 100k mono 29.5 ms, 100k stereo 45.8 ms, 1m mono 84.6 ms, 1m stereo 88.1 ms, 5m mono 193.5 ms and 5m stereo 277.5 ms. The stereo editor fixture took 180.6 ms on first load, including initial imports. These measurements include polling granularity and are not thresholds or isolated decode, reduction, memory or main-thread latency measurements. No browser heap-retention profiling was performed. Worker decoding and multiresolution reduction caches are later work if measurements justify them.

## Manual listening and full application procedure

Use a disposable notebook or copies of synthetic files; do not use irreplaceable files. To generate fixtures outside a user notebook, run:

```sh
mkdir -p /tmp/nodevision-w4a-fixtures
node --input-type=module -e 'import {fixtures} from "./scripts/wav-w4a-fixtures.mjs"; import {writeFile} from "node:fs/promises"; for (const [name,bytes] of fixtures()) await writeFile(`/tmp/nodevision-w4a-fixtures/${name}`,bytes)'
```

1. Copy `mono.wav`, `stereo.wav`, `multi.wav`, `spike.wav`, `short.wav`, `invalid.wav` and `mislabeled.wav` into a disposable test notebook. Open mono and stereo in the normal graphical editor and viewer. Confirm waveform, labels and channel changes; listen through the normal audio device and verify play, pause, seek and completion.
2. Check that switching the displayed stereo channel does not remove the other channel from playback. Inspect positive/negative spikes including the end and the short waveform. Check viewer amplitude, time and offset controls and resize the panel; note that automatic canvas resizing is not implemented.
3. Select a valid WAV replacement for a disposable file, save, reopen and listen. Try `invalid.wav` and `mislabeled.wav` as replacements and confirm rejection and unchanged original bytes. Check the visible WAV recording restriction.
4. Start playback, switch documents and close/reopen both panel types; verify playback stops and delayed loads cannot replace a newer view. Test two independent viewers and normal workspace tab activation. Use browser developer tools to observe errors and repeated openings.
5. Test a representative non-WAV file and microphone recording only if available, using disposable files and explicitly granting microphone access. Confirm expected playback, preview, replacement and recording behavior. Verify audible output separately from the muted automated test.

## Next scope

W4-B should address the measured large-waveform UI blocking and resize behavior with profiling and a narrowly scoped viewport/reduction design, while finishing full-workspace and audible validation. The separately planned waveform Layers phase should follow its own approved scope; no layer or physical-output behavior was added here.

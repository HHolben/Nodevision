# INST-0.19A: Kali microphone and trusted DMS integration

## Current evidence

Henry's previously approved reference recording and its metadata were copied to the Git-ignored, mode-0700 directory `ApplicationSystem/build/inst019-private`. The copied WAV SHA-256 is `9e7b13fbad0121da93441a965f80f5cd35cebae9b92df3a04dbc303a3b50534d`; the JSON SHA-256 is `647594607f5f5eebe4f8f3bfd107d5472acdb1c3a17d9a361bc363c9201d2c34`. Both match their source files and the WAV hash matches the metadata. The files are private user data; do not commit or export them. They are build artifacts and can be removed by a build cleanup.

Chromium now works in this guest. A disposable actual Nodevision browser workspace imported the preserved WAV and matching metadata through **Edit → Record Signal**, displayed its two-channel waveform, selected the second channel, exercised undo/redo, saved and reopened the exact PCM, exported a destination-hash-bound manifest and reattached it after reopening. The captured private screenshot `ApplicationSystem/build/inst019-private/waveform.png` was inspected and shows a five-second waveform with visible transients. This test used a disposable notebook and did not listen to audio; it does not prove audible playback.

After separate explicit approval, the new DMS path recorded five seconds through the selected guest HDA input and the existing recording controller. `ApplicationSystem/build/inst019-private/dms-recording.wav` is stereo PCM16 at 48 kHz with 240,000 frames and nonzero samples in both channels; its SHA-256 is `54a67406ff672d7611142854dfce2b5db1e7acf0b0370f607bf921c5aabd7ad2` and matches `dms-recording.json`. The session reported `adapter-stop-completed`; afterward no PipeWire source-output stream was listed, the input was suspended, and `fuser` reported no capture-device holder. The new WAV and metadata also passed the browser import, channel selection, undo/redo, save/reopen, metadata export and reattachment tests, and its screenshot `dms-waveform.png` was inspected. The browser audio element played that file to completion; a Kali `paplay` replay subsequently exited successfully and Henry confirmed hearing the expected sound, without specifying which playback he heard. No PortAudio discontinuity was reported, which is not independent proof of upstream continuity.

## Engineering implementation

The existing PortAudio observation bridge provides manual live enumeration. The separate `PortAudioTrustedCapture.mjs` explicitly enrolls one selected guest endpoint for a trusted caller, without granting permission. A principal must receive per-channel DMS permission before `SampledSignalSessions` will open it. `PortAudioStreamAdapter.mjs` launches `portaudio_stream_worker.py`, which reuses `microphone_reference.acquire` and forwards bounded, ordered PCM16 blocks without an intermediate WAV. The existing sampled-signal buffer and recording controller own the review, Apply and WAV edit. The worker checks the selected index/name/backend and actual stream rate and channel count. Its callback never waits for the consumer; a full queue or PortAudio discontinuity fails the acquisition. Final samples are held until stream closure is confirmed. A parent pipe requests worker cancellation if its parent disappears.

This is an explicitly operated **standalone engineering surface**, not an application-server provider and not a protection boundary against untrusted processes running as the same user. It must be run in a trusted Kali session where untrusted Notebook execution is excluded. It cannot be used by the ordinary workspace's Record Signal toolbar as a live source. Connecting those requires a reviewed trusted acquisition authority, user authorization, lifecycle and explicit transfer into the ordinary workspace; the present implementation does not weaken or bypass that boundary. The guest HDA/ALSA endpoint is not a uniquely identified host microphone. Enumeration alone cannot establish permission or all supported sample rates; one particular 48 kHz stereo reference capture was observed previously.

The capture enrollment offers explicit complete-list reconciliation: a missing or replaced endpoint invalidates its session and requires fresh enrollment. The standalone command currently checks a fresh listing at start and relies on the stream to report disconnects during capture; it does not automatically poll discovery while recording. Matching a transient index and name cannot authenticate a device. Duration is limited to 30 seconds and four million samples. No output device is opened by the capture adapter.

Hardware-free checks cover default denial, channel ordering, cancellation, discontinuity, endpoint removal, failed-start cleanup, DMS/controller handoff, and actual Python worker transport with a fake PortAudio module. The baseline oscilloscope reference tests also pass with access to a disposable local socket pair. The shared session contract continues to support finite calibrated voltage batches and trigger-relative origin; microphone-specific normalized PCM and uniform audio timing remain confined to this adapter. Physical DPO2004B identity, USBTMC framing, calibration and disconnect behavior remain unverified until supervised instrument acceptance.

## Supervised five-second adapter test

Only run a new capture with Henry's explicit participation and approval. Use the Kali VM, not Fedora host access. The temporary dependency is available in this session at `/tmp/nodevision-inst018-deps`; provide `sounddevice` to the guest Python environment if that directory is lost. Start by listing endpoints without recording:

```sh
PYTHONPATH=/tmp/nodevision-inst018-deps python3 scripts/instrumentation/microphone_reference.py list
```

Confirm the fresh exact index, name and host API, then substitute them in the following interactive command. It opens a fresh recording only after the operator types `RECORD` at its prompt. Existing output files are refused. Keep the output directory private; avoid running untrusted same-user Notebook processes during capture.

```sh
PYTHONPATH=/tmp/nodevision-inst018-deps node scripts/instrumentation/record_portaudio_dms.mjs \
  --device 0 --expect-name 'HDA Intel: Generic Analog (hw:0,0)' --expect-host-api ALSA \
  --rate 48000 --seconds 5 --channels 2 \
  --output "$PWD/ApplicationSystem/build/inst019-private/dms-recording.wav" \
  --metadata "$PWD/ApplicationSystem/build/inst019-private/dms-recording.json"
```

Speak or tap while the recording runs. A successful command requires the DMS session to complete and the worker to report cleanup, and prints a WAV hash. Independently inspect the WAV and metadata, listen to the result, and confirm that the guest device is no longer held. No reported PortAudio discontinuity does not establish complete upstream continuity. If a capture fails, loses its device, reports a discontinuity or has unconfirmed cleanup, treat it as failed and inspect the guest audio session before any separately approved retry.

For browser regression without hardware access:

```sh
NV_WAV_RELEASED_FIXTURE="$PWD/ApplicationSystem/build/inst019-private/recording.wav" \
NV_WAV_RELEASED_MANIFEST="$PWD/ApplicationSystem/build/inst019-private/recording.json" \
node scripts/test-wav-rec7-workspace.mjs
```

For manual audible acceptance, open a compatible stereo 48 kHz WAV in the ordinary Nodevision editor, select its matching source metadata first, then import the WAV through **Edit → Record Signal**. Inspect each channel, press the audio player's Play button with Henry present, make an edit, undo/redo, save, reopen and reattach an exported destination manifest. Preserve the original. The browser's playback completion does not by itself verify that sound reached a listener.

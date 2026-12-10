# INST-0.18A: Kali guest microphone checkpoint

## Observations

Henry's existing `/home/henry/mic-test.wav` is a complete, five-second PCM16 WAV: 48,000 frames/second, two channels, 240,000 frames and 960,000 PCM bytes. Its SHA-256 is `d0a434a95954b92ed1ce420ceee004f24921a26d278193ce292216eee9b28229`. Both channels contain nonzero samples. This does not establish whether the intended rhythm is audible or prove uninterrupted capture; Henry reported making and playing the recording with `arecord`.

The Kali PipeWire default source is `alsa_input.pci-0000_00_04.0.analog-stereo`, reported as 48 kHz, two-channel signed 16-bit audio. The guest identifies its card as QEMU HDA/Generic: it does not reveal the host microphone's physical identity. The standalone PortAudio listing exposes ALSA input index 0, `HDA Intel: Generic Analog (hw:0,0)`, with two input channels and a reported default rate of 44,100 Hz. A default rate does not establish the set of supported rates. PortAudio did not report the PipeWire source name, so equivalent routing and successful 48 kHz acquisition remain to be established. Indices can change; re-list before use.

The new explicitly registered engineering discovery provider feeds actual PortAudio listings into the existing DMS discovery coordinator and reconciler. Its observed endpoints remain origin, operation and authorization unknown, with potential capabilities only; it offers no acquisition adapter and is not registered with the application server. On the guest, the standalone inventory successfully listed eight endpoints, including the selected HDA input. Enumeration reports an endpoint as available in the registry; it does not prove that an input stream can be opened. PortAudio indices and names are not stable or authenticated identities, even when they match. Tests cover changes, incomplete listings, cancellation, disposal and rejection of acquisition on an unready observation.

The existing sampled-signal adapter accepted the real file and preserved all samples. A component regression exercised Nodevision's actual import and recording-document functions, drawing to a test canvas, editing, one-step undo/redo, and save/reopen to a disposable file. This is not a graphical browser, audible playback, or production persistence acceptance test. The document deliberately retains one undo transaction.

With Henry's explicit approval, the standalone reference captured `/tmp/nodevision-inst018a-JRuNd342/recording.wav` and hash-bound metadata in the same private directory. It reported 240,000 stereo PCM16 frames at 48 kHz, with no PortAudio discontinuity reported. Independent inspection confirmed complete data, nonzero samples in both channels, and SHA-256 `9e7b13fbad0121da93441a965f80f5cd35cebae9b92df3a04dbc303a3b50534d` matching the metadata. The reference closed and exited successfully; immediately afterward PipeWire had no source-output stream, its source was suspended, and `fuser` reported no process holding the capture device. This supports cleanup but does not independently prove the full upstream route or continuity. The real capture passed the component regression. The Python reference's five fake-backend tests also passed, including failure and stream-close paths. An earlier Chromium blank-page check failed independently of Nodevision; the current environment was not repeatedly restarted and browser tests remain unexecuted. The recording is temporary and may disappear on reboot.

## Supervised next steps in Kali

Run from the checkout in a trusted session excluding untrusted same-user Notebook processes. The standalone reference has the invoking user's device permissions and is not a security boundary against same-user processes. No Fedora access or permission changes are required by these instructions. The temporary Python dependency installed for this session may disappear after reboot; `PYTHONPATH=/tmp/nodevision-inst018-deps` applies only while that directory exists. Use the existing guest audio environment and re-list:

```sh
PYTHONPATH=/tmp/nodevision-inst018-deps python3 scripts/instrumentation/microphone_reference.py list
```

Only after Henry explicitly approves a new live recording, select the freshly observed input, create a private directory with `umask 077`, and run the reference with exact index, name and host API from the current list. For the endpoint observed in this session, the intended format is `--seconds 5 --rate 48000 --channels 2`. Verify the rate is accepted and listen to the result. Capture must stop on an identity mismatch, reported discontinuity, failed close, missing signal or unexpected route. A successful run reports stream settings and no PortAudio-reported discontinuity; that alone does not prove the complete upstream path or continuity. See [the reference operation and explicit import procedure](inst-017-supervised-hardware-reference.md) for command syntax and handling partial results.

The real-file component regression, including import and hash verification of its metadata, can be repeated without accessing a microphone:

```sh
node --import ./scripts/register-browser-test-imports.mjs \
  scripts/instrumentation/real_microphone_regression.mjs \
  /tmp/nodevision-inst018a-JRuNd342/recording.wav /tmp/nodevision-inst018a-JRuNd342/recording.json
```

An explicitly invoked, read-only DMS inventory runs independently of the application and does not start recording:

```sh
PYTHONPATH=/tmp/nodevision-inst018-deps node scripts/instrumentation/portaudio_dms_inventory.mjs
```

On a working Chromium host, the existing disposable workspace browser test can use the real file explicitly:

```sh
NV_WAV_RELEASED_FIXTURE=/home/henry/mic-test.wav node scripts/test-wav-rec7-workspace.mjs
```

That automated check covers the supplied file's import, undo/redo and application save/reopen, but does not establish audible playback. For full acceptance, open/create a compatible stereo 48 kHz WAV in Nodevision, use **Edit → Record Signal** and its explicit WAV import, inspect the displayed waveform, play and listen, edit, undo/redo, save, and reopen. Preserve the original recording. No full GUI acceptance is claimed until actually observed.

The provider currently supports live enumeration only. A trusted, authorized live sampled-signal acquisition adapter, lifecycle/permission integration and a safe application handoff remain to be implemented and verified before live recording can be offered in Nodevision. Preserve the existing production authorization boundary and keep authored Notebook code from obtaining microphone access. The scope's DPO2004B identity and waveform acquisition remain unverified until its separate supervised USB connection and acceptance; the shared sampled-signal contract supports both audio and calibrated voltage batches.

# INST-0.17: supervised hardware reference

These are standalone engineering prototypes, not the Nodevision production hardware service. They run only when explicitly invoked and do not start a network listener. They use the invoking user's existing OS device permissions. They do not protect against untrusted same-user host processes: run them in a trusted environment where authored Nodevision execution is excluded or under an appropriately isolated identity. Treat the terminal session, saved signals and engineering reports as user-controlled; do not publish device access to Notebook code. The INST-0.15 protected deployment candidate and production gates remain unchanged.

Henry confirmed a **Tektronix DPO2004B connected by USB**. That is a user-provided model, not a device identification by these tools. No physical device has been enumerated or opened during development. The PortAudio and USBTMC adapters have fake-backend tests only; real backend framing, device access, sample continuity, calibration, cancellation and release require supervised Fedora testing. The earlier workplace Python program was not supplied and was not used.

## Dependencies and setup

Run the following only on the intended Fedora machine, from the Nodevision checkout, with Henry present. Node.js, Python 3 and a functioning audio session are needed. `python-sounddevice` uses PortAudio; the scope reference uses the Linux USBTMC character driver and Python's standard library on x86-64 or AArch64. See [sounddevice installation](https://python-sounddevice.readthedocs.io/en/latest/installation.html). A Fedora `python3-sounddevice` package is also [available for listed Fedora releases](https://packages.fedoraproject.org/pkgs/python-sounddevice/python3-sounddevice/); package availability depends on the installed release.

If the required libraries are not already installed, one optional user-owned environment is:

```sh
python3 -m venv "$HOME/.local/share/nodevision-inst017-venv"
"$HOME/.local/share/nodevision-inst017-venv/bin/python" -m pip install sounddevice
nv_python="$HOME/.local/share/nodevision-inst017-venv/bin/python"
```

This does not install the system PortAudio library; use the administrator's normal package process if it is absent. Alternatively set `nv_python=python3` when the dependency is already available to that interpreter. No dependency installation or system permission change was made during development.

```sh
umask 077
mkdir -p "$HOME/nodevision-inst017"
"$nv_python" -c 'import sounddevice; print("PortAudio reference library available")'
```

## Microphone: identify, record, inspect

With Henry's explicit participation, list PortAudio endpoints:

```sh
"$nv_python" scripts/instrumentation/microphone_reference.py list
```

Choose an input with sufficient `max_input_channels`. Copy its exact `index`, `name` and `host_api` from this listing. Indexes are transient, names can be duplicated, and a matching name and index do not prove physical identity. PortAudio does not reliably classify the source as physical or virtual, report every supported rate, or prove that it is accessible. The listed default rate is not a complete capabilities list; the record command checks the selected format before opening.

With the intended microphone selected and permission granted by the existing desktop, substitute the three observed values below and use new output names:

```sh
"$nv_python" scripts/instrumentation/microphone_reference.py record \
  --device 0 --expect-name 'EXACT NAME FROM LIST' --expect-host-api 'EXACT HOST API FROM LIST' \
  --seconds 5 --rate 48000 --channels 1 \
  --output "$HOME/nodevision-inst017/microphone.wav" \
  --metadata "$HOME/nodevision-inst017/microphone.json"
```

Speak for five seconds. Ctrl+C cancels. The tool refuses existing files, a changed index/name/backend, unsupported configuration, reported overflow, malformed blocks and unconfirmed close. It reports the PortAudio stream rate and channels; the underlying audio server may resample, and absence of a reported overflow does not prove uninterrupted or unprocessed physical audio. If setup is unsupported, choose a configuration the backend accepts and repeat with new output names. Stop on uncertain device identity, failed close, missing audio or unexpected discontinuity.

Independently inspect the resulting WAV:

```sh
"$nv_python" -c 'import sys,wave,struct; w=wave.open(sys.argv[1],"rb"); n=w.getnframes(); c=w.getnchannels(); b=w.readframes(n); v=struct.unpack("<%dh"%(n*c),b); print("rate",w.getframerate(),"channels",c,"frames",n,"seconds",n/w.getframerate(),"PCM min/max",min(v,default=0),max(v,default=0)); w.close()' "$HOME/nodevision-inst017/microphone.wav"
```

Confirm approximately five seconds, expected channels and nonzero speech; listen, check the microphone indicator and confirm the device is released. The separate JSON's hash binds it to the WAV, but its contents are not authenticated.

## DPO2004B: identify and retrieve one waveform

With the scope connected and Henry supervising, the following only reads Linux USBTMC sysfs/device metadata; it does not open the instrument or send a command:

```sh
node scripts/instrumentation/list_dpo2004b_usb.mjs
```

A matching `0699:039b` observation and serial are candidates, not a successful instrument identity check. If none appears, the kernel may not expose a USBTMC node; stop and review the driver and device-specific permissions. Substitute the exact observed node and serial below. If the endpoint cannot be opened, stop and use the administrator's reviewed device-specific procedure. Do not use `sudo`, detach a driver, or broaden permissions as a workaround without that review. The reference uses the kernel's USBTMC interface; it does not use PyVISA-py, whose upstream implementation may detach a kernel driver and issue USB remote-control setup during open.

```sh
nv_scope='/dev/usbtmc0'
nv_serial='REPLACE_WITH_ACTUAL_SERIAL'
"$nv_python" scripts/instrumentation/tek_dpo2004b_reference.py identify --device "$nv_scope" --serial "$nv_serial"
```

The identifier checks USB sysfs identity and driver before and after opening the exact character device, takes a cooperative advisory lock, confirms a five-second kernel I/O timeout, issues `*IDN?` and read-only state/source queries, requires the response manufacturer, DPO2004B model and serial to match, then closes its descriptor. Advisory locks do not exclude noncooperating applications. Stop on a mismatch, unsupported locking or timeout, or unconfirmed cleanup. The report is not cryptographic device authentication.

For a capture, manually stop the scope and select CH1 as the data source on the instrument. Configure its waveform transfer for the documented binary Y-format, one- or two-byte integer data, seconds and volts, with point offset zero; choose a bounded record and a known safe test signal. The tool does not change instrument settings, acquire a new trace, or enable outputs. It checks the selected source, stopped state, preamble, block size and post-read state/count/source:

```sh
"$nv_python" scripts/instrumentation/tek_dpo2004b_reference.py capture \
  --device "$nv_scope" --serial "$nv_serial" --channel CH1 --output "$HOME/nodevision-inst017/scope-capture.json"
node scripts/instrumentation/export_dpo2004b_reference.mjs \
  "$HOME/nodevision-inst017/scope-capture.json" "$HOME/nodevision-inst017/scope.csv"
"$nv_python" -c 'import json,sys; d=json.load(open(sys.argv[1])); p=d["preamble"]; print("identity",d["identity"],"channel",p["channel"],"points",p["points"],"interval",p["xIncrement"],"origin",p["xZero"],"voltage scale/offset",p["yMultiplier"],p["yOffset"],p["yZero"],"trigger",d["triggerRelationship"])' "$HOME/nodevision-inst017/scope-capture.json"
```

The JSON retains the raw binary block and preamble; CSV contains frame, time, raw code and calibrated volts. Compare known voltage, timing and waveform shape with the scope and an independent reference. Counter/state checks do not prove an atomic snapshot or trigger relationship. The USBTMC prototype currently requires a newline after the binary block, requests a verified five-second kernel I/O timeout, and enforces a 60-second session deadline between I/O calls; actual DPO2004B, kernel behavior and cleanup under an uninterruptible driver call remain unverified. Confirm the session is closed after success, cancellation, timeout and disconnect. Stop if any result is uncertain.

## Explicit WAV conversion and Nodevision import

Choose the physical voltage corresponding to PCM full scale and the destination WAV rate. This example maps ±2 V to full scale and explicitly resamples to 48 kHz; substitute values appropriate to the measured trace:

```sh
node scripts/instrumentation/convert_dpo2004b_reference.mjs \
  --capture "$HOME/nodevision-inst017/scope-capture.json" --output "$HOME/nodevision-inst017/scope.wav" \
  --manifest "$HOME/nodevision-inst017/scope-manifest.json" --volts-full-scale 2 \
  --rate 48000 --rate-mode resample
```

Conversion refuses clipping and unsupported source/destination ratios greater than 16:1 or less than 1:16. Scope sample rates can exceed audio rates by much more; if conversion refuses, retain the calibrated JSON/CSV and choose an appropriate manually configured source acquisition and destination rate rather than claiming conversion succeeded. `preserve` is accepted only when source and destination rates match. Conversion metadata is bound to the exact WAV hash but is not authenticated. If WAV output succeeds and metadata output fails, the tool reports the partial result; preserve or remove it deliberately before retrying.

In Nodevision, open or create a compatible PCM16 WAV with enough destination channels. Open **Edit → Record Signal**; select the matching acquisition manifest first, then **Import an explicitly exported PCM16 WAV segment**. Choose append or overwrite, the first destination channel and placement, and approve the import. Inspect the waveform, undo and redo, save, close and reopen, and check playback. Export the associated acquisition manifest for the resulting revision before closing; retain the original source WAV and metadata. This is an explicit file transfer, not a live physical-device provider in the ordinary workspace. Browser/UI acceptance has not been rerun in this environment.

## Development checks without devices

```sh
python3 -m unittest discover -s scripts/instrumentation -p 'test_*reference.py' -v
node --test scripts/instrumentation/PortAudioObservation.test.mjs scripts/instrumentation/TekReferenceObservation.test.mjs ApplicationSystem/Instrumentation/TekDpo2000bReader.test.mjs ApplicationSystem/Instrumentation/ScopeWavConversion.test.mjs
node --import ./scripts/register-browser-test-imports.mjs scripts/instrumentation/reference_handoff.test.mjs
```

These use synthetic backends and disposable files; the descriptor test needs a host that permits a local socket pair, and the handoff test must be able to spawn disposable Python and Node processes. The final handoff test calls the actual WAV-import function with a synthetic user-event fixture; it does not prove a graphical browser or real instrument works. `ReferenceSampledSignals.mjs` converts an explicitly supplied PCM16 WAV or Tek capture into the existing sampled-signal configuration and batch representation; Tek raw codes and calibration accompany the batch separately because its contract does not carry calibration. This is an offline conversion, not an acquisition grant. The DMS observation adapters are offline projections, not registered live providers or production authorization. Production live capture still requires a reviewed device-specific authority, secure integration and acceptance of the protected deployment boundary.

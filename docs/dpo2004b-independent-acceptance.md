# DPO2004B: independent oscilloscope acceptance

This procedure is for an operator who independently chooses to test a personally authorized Tektronix DPO2004B over Linux USBTMC. Nothing here runs automatically. It does not require employer-owned software or equipment. The standalone reference uses the invoking user's operating-system access, not the protected Nodevision deployment. Close untrusted same-user Notebook and other instrument programs; an advisory lock cannot prevent a noncooperating process from opening the device. Do not expose this path to authored Notebook code.

## What has and has not been verified

The current implementation has been tested with deterministic protocol responses, a synthetic sine wave, mocked descriptor operations and disposable local transports. These tests exercise the existing DMS authorization and sampled-signal adapter, bounded transfer and calibration, failure and cleanup behavior, and offline CSV/WAV handoff. They do **not** establish that this revision works with a physical device, operating-system driver, VM USB redirection, or a particular probe and signal. Previous physical observations were made on different code and must not be counted as acceptance of this revision.

The standalone CLI captures an already stopped trace; it does not start an acquisition, control a generator, enable an output, or automatically connect to any hardware. Default identification, inspection and capture send only fixed read-only queries. Two separate opt-in actions can change transfer settings: source selection persists; the full-record option temporarily changes resolution and window and then attempts to restore them. Neither changes the measured signal or starts the scope. The DMS/production scope adapter is still tested with fake transports; the standalone physical path is not direct acquisition through the ordinary Edit → Record Signal interface.

Protocol reference: [Tektronix MSO/DPO2000B programmer manual](https://download.tek.com/manual/0770738_1.pdf), especially DATA:SOURCE, DATA:RESOLUTION, DATA:START/STOP, WFMOUTPRE and CURVE?. The manual explains that reduced data can be decimated and DATA:STOP does not automatically grow with record length. Capture checks the state, acquisition count and selected source before/after transfer, but those checks do not prove an atomic snapshot or an independently calibrated trigger relationship.

## A. Run tests without equipment

From the repository root, on Linux with Node.js and Python 3 installed:

```sh
git rev-parse HEAD
git status --short
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s scripts/instrumentation -p 'test_tek_dpo2004b_reference.py' -v
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s scripts/instrumentation -p 'test_linux_usbtmc_reference.py' -v
PYTHONDONTWRITEBYTECODE=1 node --import ./scripts/register-browser-test-imports.mjs --test --test-concurrency=1 \
  scripts/instrumentation/reference_handoff.test.mjs \
  scripts/instrumentation/TekReferenceObservation.test.mjs \
  ApplicationSystem/Instrumentation/TekDpo2000bReader.test.mjs \
  ApplicationSystem/Instrumentation/TekUsbTmcSession.test.mjs \
  ApplicationSystem/Instrumentation/TekUsbTmcLifecycle.test.mjs \
  ApplicationSystem/Instrumentation/LinuxUsbTmcFdBackend.test.mjs \
  ApplicationSystem/Instrumentation/ScopeWavConversion.test.mjs
```

The socket and worker fixtures need local Unix sockets and subprocesses; restricted sandboxes may refuse them. They do not enumerate or open instruments. For an acceptance of the **latest commit**, first ensure this implementation has been reviewed and committed, check out the desired latest commit, and ensure `git status --short` is empty. Record the full commit ID and test output. A dirty checkout tests a working tree, not the commit alone. Do not interpret synthetic tests as physical acceptance.

## B. Prepare an independently authorized device

1. Review the instrument and probe safety instructions, ratings, grounding and setup. Connect a known safe periodic signal within those ratings to CH1, select the correct probe attenuation in the instrument, and ensure the trace is stable and not visibly clipped. Note the actual displayed frequency, peak-to-peak voltage, vertical scale, time scale and probe setting. A generator's nominal output alone is not evidence of the voltage at the probe.
2. Connect or redirect the USB instrument into the intended Linux system, and stop acquisition using its controls. This tool is tested for x86-64 and AArch64 Linux and requires the kernel USBTMC driver, a character device, a verified I/O timeout and access to that specific device. If access is missing, use the administrator's reviewed, device-specific permission procedure; do not run the application as root or broadly open USB permissions. A VM must have the device redirected to the guest.
3. In a trusted terminal at the committed checkout, set `umask 077`. The following creates a new private, Git-ignored artifact directory and passively lists USBTMC candidates. It does not send a command to a scope:

```sh
umask 077
mkdir -p ApplicationSystem/build/inst019-private
nv_scope_dir=$(mktemp -d "$PWD/ApplicationSystem/build/inst019-private/scope-acceptance-XXXXXX")
git rev-parse HEAD > "$nv_scope_dir/revision.txt"
node scripts/instrumentation/list_dpo2004b_usb.mjs
```

Copy the exact candidate node and USB serial from the listing into the following shell variables. A listing is not proof of the device's identity; the next command checks its ID response. Never assume a previously used device number or serial is still current.

```sh
nv_scope_node='/dev/usbtmc0'       # replace with the observed node
nv_scope_serial='REPLACE_SERIAL'   # replace with the observed serial
python3 -B scripts/instrumentation/tek_dpo2004b_reference.py identify \
  --device "$nv_scope_node" --serial "$nv_scope_serial" --idn-only
```

Expect Tektronix, DPO2004B and the selected serial. Stop on mismatch, permission errors, unsupported timeout, unexpected instrument state, or other errors. The selected device is locked cooperatively and the descriptor is closed by the tool; an interrupted driver or system crash can still leave cleanup uncertain.

## C. Inspect and retrieve one stopped trace

With the trace stopped and the selected channel visible, inspect the transfer configuration. This sends queries only:

```sh
python3 -B scripts/instrumentation/tek_dpo2004b_reference.py inspect-transfer \
  --device "$nv_scope_node" --serial "$nv_scope_serial"
```

Check the stopped state, source, resolution, start, stop and record length. If the transfer source is not CH1, use the instrument controls if available or, **only if you intend to change its transfer source**, run the explicit command below. It changes DATA:SOURCE persistently, reports the previous value, verifies the new value, and reads no waveform. Restore the prior source independently if desired.

```sh
python3 -B scripts/instrumentation/tek_dpo2004b_reference.py select-source \
  --device "$nv_scope_node" --serial "$nv_scope_serial" --channel CH1 --confirm-source-change
```

For complete-record verification with no setting changes, configure the scope for binary normal Y points, seconds and volts, FULL transfer resolution, start 1 and stop at least the complete record length, then run:

```sh
python3 -B scripts/instrumentation/tek_dpo2004b_reference.py capture \
  --device "$nv_scope_node" --serial "$nv_scope_serial" --channel CH1 \
  --require-full-record --output "$nv_scope_dir/capture.json"
```

Alternatively, if the operator explicitly authorizes a temporary change to DATA:RESOLUTION, DATA:START and DATA:STOP, the following command configures only those transfer settings for one complete read and attempts to restore and verify the originals. It refuses records over four million points. If restoration is unconfirmed, stop and inspect/restore the scope settings manually; a disconnected instrument, hard process kill, kernel hang or power failure can prevent restoration. This command is an alternative to the preceding capture, not a retry to run automatically.

```sh
python3 -B scripts/instrumentation/tek_dpo2004b_reference.py capture \
  --device "$nv_scope_node" --serial "$nv_scope_serial" --channel CH1 \
  --configure-full-record --confirm-transfer-changes --output "$nv_scope_dir/capture.json"
```

The reference accepts binary signed or unsigned one- or two-byte Y samples. If binary transfer is not configured or a format is rejected, consult the manufacturer manual and configure it deliberately; the commands above do not change encoding. Neither capture overwrites an existing file. Do not automatically retry a failure. Record the exact error and the device's state first. The raw file contains the binary block, timing, calibration, identity and verified full-transfer window; these fields are not cryptographically authenticated.

## D. Evaluate the capture offline

These commands do not access hardware:

```sh
node scripts/instrumentation/analyze_dpo2004b_reference.mjs "$nv_scope_dir/capture.json"
node scripts/instrumentation/export_dpo2004b_reference.mjs "$nv_scope_dir/capture.json" "$nv_scope_dir/capture.csv"
sha256sum "$nv_scope_dir/capture.json" "$nv_scope_dir/capture.csv"
```

Compare identity, channel, record length, time origin and interval, voltage range, frequency estimate and CSV waveform shape with the scope's stopped display. The frequency estimator uses rising mean crossings and is only a rough diagnostic for a suitable periodic signal with at least three crossings; noise, aliasing and partial periods may mislead it. Rail codes can indicate saturation, but their absence does not prove an unclipped input. Compare an independent reference and probe settings before claiming calibrated accuracy. Verify that the instrument is no longer held by this program and the original transfer settings are restored where applicable. Preserve raw JSON, CSV, the recorded commit, displayed measurements and any errors privately.

For a separate WAV experiment, choose a safe explicit voltage full scale and destination sample rate. The converter refuses unsupported rate ratios greater than 16:1; high-frequency oscilloscope records often cannot meaningfully be resampled to audio rates, and a 1 MHz signal is not audible in a 48 kHz WAV. Retain JSON/CSV as the measurement record. See the explicit conversion and import instructions in [the existing engineering guide](inst-017-supervised-hardware-reference.md#explicit-wav-conversion-and-nodevision-import). The scope-to-WAV manifest is integrity-linked to its WAV but is not authenticated.

Record acceptance separately for device identification, transfer settings, stopped waveform, sample count, timing, voltage/frequency comparison and cleanup. Only mark each item physically verified after the corresponding operator observation on the recorded revision.

# INST-022-P2/P3 — Tektronix AFG3102 status and qualification

P3 adds a model-specific simulator, protected output service and output adapter. The simulated workflows have been exercised without a physical instrument. **Physical AFG output is not qualified or approved for acceptance yet:** the original model, firmware, serial matching, worker behavior and electrical waveform have not been verified on the instrument. The source-revision lease is cooperative and needs a stronger independent authority before the physical safety boundary can be considered complete. No physical output was authorized or generated during this development. The work is uncommitted; it cannot reach Fedora by `git pull` until included in an authorized update.

## Manufacturer references and constraints

The [AFG3000 programmer manual, 071-1639-04](https://download.tek.com/manual/071163904WEB_0.pdf) lists the original AFG3102 and documents identification, output state, configuration, edit-memory binary transfer and readback. Its cover states firmware 3.0.0 and above; check the actual generator firmware before relying on its commands. The [original AFG3000 data sheet](https://download.tek.com/datasheet/AFG3000_Series_Arbitrary-Function_Generators_Datasheet_76W-18656-5.pdf) lists two channels and 2–131,072 arbitrary-waveform points. The documented example uses codes 0–16382; acceptance of 16383 needs separate verification. The data sheet's internal DAC rates do not establish that an arbitrary input sample clock can be reproduced exactly. Electrical voltage, interpolation and timing displayed in Nodevision are predictions, not measurements.

The adapter uses edit memory and does not write persistent waveform memories. It restricts the load to 50 Ω or high impedance, applies conservative voltage limits, refuses configurations with active modulation, sweep, burst, inversion, signal combination or concurrent settings, and rejects changed settings or waveform readback. It currently supports continuous output only. The other channel is not deliberately modified; because edit memory is shared, both outputs must be off before upload or configuration.

## Beginning versus end

| Requirement | Beginning | End | Verification and limits |
|---|---|---|---|
| Physical discovery | Implemented | Retained | Synthetic browser discovery; AFG hardware not tested |
| Identification | Implemented | Retained and bound to review | Simulated identification and exact-model checks |
| Read-only inspection | Implemented | Retained | Simulated browser inspects both channels |
| Model-specific simulator | Missing | Stateful byte-stream simulator | Component and browser workflows; not proof of physical behavior |
| Protected output service | Missing | Implemented, further safety work needed | Separate upload, configuration and enable reviews; revision lease is workspace-reported |
| Production write adapter | Missing | Implemented for original AFG3102 | Simulated transport and restricted Python worker; hardware unverified |
| CH1 and CH2 selection | Missing | Implemented | Both channels tested on simulator |
| Waveform conversion | Partial | Explicit resampling, calibrated source and bounded binary codec | Unit and browser tests; no silent clipping; physical reconstruction unmeasured |
| Electrical preview | Partial | Source/predicted overlay with voltage, timing and error estimates | Browser tests; estimates are not physical measurements |
| Binary waveform upload | Missing | Implemented for edit memory | Simulator and Python-worker socket test |
| Upload verification | Missing | Byte-for-byte readback | Simulator, malformed and interrupted transfer tests |
| Configuration readback | Missing | Implemented | Simulator, including mismatch and changed mode |
| Output activation | Missing | Separately reviewed | Both simulated channels; no physical activation |
| Confirmed shutdown | Missing | Disable and readback, with unknown-state reporting | Simulated success and failure; real disconnect/worker failure unverified |
| Failure recovery | Missing | Cancellation, expiry and retry paths | Synthetic failure, disconnect, failed shutdown and retry tests; further lifecycle review needed |
| Diagnostic export | Missing | Copy/export of bounded diagnostics | Partial: does not yet cover every requested instrument error, expected/actual response or memory detail |
| End-to-end browser campaign | Partial | Simulated upload, activation, shutdown and calibrated scope pipeline | Browser cases passed; full requested waveform/failure and microphone campaign not yet complete |
| Oscilloscope-to-generator pipeline | Missing | Released calibrated in-memory CH1 source | Synthetic scope acquisition through simulator; voltages and nominal interval independently compared |
| Fedora deployment readiness | Partial | Ordinary source startup and release dependency fixes | Local startup exercised; Fedora deployment and physical access remain unverified |

## Operation and boundaries

Select **View → Play Signal**, choose the simulated AFG3102, select a WAV channel or a released calibrated scope source, choose a region and the electrical settings, then preview. Changing the number of samples requires explicitly allowing resampling; oversized sources need a supported output sample count and resampling approval. Frequency and period update one another. The graph distinguishes source/prediction and, after simulated activation, the waveform decoded from simulator memory. Sample interval and output voltages are nominal estimates.

The physical service is connected to ordinary Nodevision startup but needs the outstanding safety review and physical qualification above. It requires a fresh identification, exact model, connection generation, matching USB and instrument serial, and separate isolated user actions to upload, configure and enable. The review binds the converted binary block, digest, channel and requested settings. No unrestricted SCPI endpoint is exposed to authored notebooks. On cancellation, source changes, lease expiry or shutdown, it tries to disable and read back the selected output. If communication prevents confirmation, it reports **Output state unknown — verify and disable the physical instrument manually**. Never infer that a disconnected instrument stopped outputting. The document and revision are reported by the workspace, and their lease is not an independent attestation of the current in-memory editor state.

## Verification record

- `scripts/inst-022-p3-afg-browser.mjs`: simulated CH1/CH2 isolated upload, configuration, enable, decoded output and shutdown.
- `scripts/inst-022-p3-physical-review-browser.mjs`: real protected review service and UI over a simulated device, no physical device.
- `scripts/inst-022-p3-scope-to-afg-browser.mjs`: simulated DPO2004B acquisition and release, conversion of 10,000 calibrated samples, independent simulated-memory voltage check and shutdown.
- `LinuxUsbTmcFdBackend.test.mjs`: restricted real Python worker connected to a disposable socket simulator; rejects unrelated commands and uploads/reads back 131,072 points.
- AFG adapter/session tests: known waveform families, both channels, invalid proposals, denied authorization, altered identity/configuration, interrupted upload, malformed readback, disconnect, lease expiry, failed shutdown and retry.
- `scripts/inst-022-audio-browser.mjs`, `scripts/inst-022-p2-usb-identification-browser.mjs` and `scripts/inst-021-p3d-browser-waveform.mjs`: muted speaker/generic output, identification/inspection and simulated scope regressions.
- `scripts/inst-021-p2b-single-tab.mjs`: generated mono and stereo audio through release, Apply and Save; stereo also reopens. `scripts/test-protected-microphone-ui.mjs` with `NODEVISION_UI_TEST_MIXDOWN=1 NODEVISION_UI_TEST_SPECTRAL_DIAGNOSTICS=1` compares generated stereo input against exported mono output, applies, saves and reopens with playback muted. Fake input exhibited discontinuities; the comparison uses actual input spectra rather than assuming equal long-window input amplitudes.
- `SignalOutputConversion.test.mjs`: a 262,144-sample source requires explicit filtered resampling to fit 131,072 points; the source stays unchanged.

Tests use simulated instruments and generated audio. The AFG model's actual output, frequency, phase, DAC interpolation, scaling, behavior under disconnection and OS-specific USBTMC access are not verified by these tests. The simulator's modeled command subset and successful transfers do not prove compatibility with a particular firmware.

## When the instrument is available

1. Once the change has been independently reviewed, committed and included in the Fedora update with authorization, connect the generator by USB and start Nodevision normally with `node start-servers.js`.
2. Open a WAV, choose **View → Play Signal**, refresh outputs and select the USBTMC candidate. Choose **Identify instrument** and approve the isolated review. Confirm the actual model and firmware, then use the separately reviewed read-only inspection. These steps do not enable output.
3. If the device does not appear, check USB bus visibility and USBTMC driver binding separately from `/dev/usbtmc*` permissions. If access is denied, correct the OS permissions; do not run Nodevision as root. Check Python 3 and local browser pop-up access if the review cannot open. Matching USB and instrument serials are currently required.
4. Stop at identification/inspection until the source-revision boundary and physical-output qualification have been reviewed. Record the model, firmware and sanitized diagnostics for the next stage. After that review, physical output testing needs an explicitly authorized, appropriately loaded setup, separate approvals, independent measurement, and a manual shutdown plan.

Practical status: the simulated AFG can be selected, uploaded to, operated on either channel, inspected as decoded simulator output and disabled with simulated readback. The original-model production adapter exists but is not physically qualified. The remaining physical work includes verifying communication, actual electrical output and shutdown against the particular instrument; the source-revision authority and portions of the software qualification are still unfinished independently of hardware.

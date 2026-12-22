# INST-022-P2 — Tektronix AFG3102 progress and remaining work

**Status: incomplete.** Discovery, isolated identification and separately authorized read-only configuration inspection are implemented and exercised with synthetic instruments. The actual model and firmware have not been confirmed. There is no physical AFG waveform upload, configuration, activation or shutdown implementation. Do not use the software for physical output acceptance yet. The existing generic virtual AWG remains a simulation and is not an AFG3102 simulator. No physical generator was accessed or energized during development.

## Manufacturer references and model boundaries

- [AFG3000 Series programmer manual, 071-1639-04](https://download.tek.com/manual/071163904WEB_0.pdf): identifies the original AFG3102 in its model list and specifies `*IDN?` (p. 2-24), `OUTPUT:IMPEDANCE?` and `OUTPUT:STATE?` (pp. 2-33–34), source waveform, frequency, voltage and offset (pp. 2-54, 2-61, 2-87–91), edit-memory transfer and readback (p. 2-104), and a big-endian transfer example (pp. 4-3–4). The identification response contains manufacturer, model, serial and firmware. The example uses codes 0 through 16382; whether code 16383 should be accepted requires further verification.
- [Original AFG3000 series data sheet](https://download.tek.com/datasheet/AFG3000_Series_Arbitrary-Function_Generators_Datasheet_76W-18656-5.pdf), pp. 2–3: AFG3102 has two channels, 14-bit arbitrary waveform resolution, and 2–131,072 points. For lengths through 16,384 it lists a 1 GS/s internal DAC rate; longer lengths use 250 MS/s. Arbitrary waveform repetition range is 1 mHz–50 MHz continuous and 1 mHz–25 MHz burst. This internal DAC rate is not proof that an arbitrary source's sample clock can be set to `N × repetition frequency` or that samples are output exactly once per cycle. Electrical fidelity and timing require further analysis.
- The data sheet gives 20 mVpp–10 Vpp into 50 Ω and 40 mVpp–20 Vpp open circuit for this model, with additional configuration restrictions. The impedance setting is 1 Ω–10 kΩ or high impedance; the documented high-impedance readback is `9.9E+37`. Amplitude/offset interactions, frequency-dependent limits, concurrent channel settings, output limit and protection settings must be verified before any write implementation. Do not use the profile alone as an electrical validator.
- [Later AFG3000 programmer manual](https://download.tek.com/manual/AFG3000-Series-Arbitrary-Function-Generator-Programmer-EN.pdf), Appendix B: original dual-channel AFG3000 instruments use shared edit memory; later C firmware may have separate edit memories. AFG3102B/AFG3102C and other models are not assumed compatible. Only an exact Tektronix AFG3102 identity displays the original model profile.
- The original manual documents `TRACE:DATA EMEMORY,<block>` and `TRACE:DATA? EMEMORY` for temporary edit memory, `TRACE:COPY` for persistent user memory, `SOURCE:FUNCTION EMEMORY` for selection, `*OPC?` for completion, `SYSTEM:ERROR:NEXT?` for error/event retrieval and `OUTPUTn:STATE ON/OFF/?` for output control. These commands are **not implemented as physical output operations**. Reading the error/event queue itself changes queue state; diagnostics must account for that rather than silently consuming prior errors.

## Implemented architecture

The ordinary Play Signal toolbar combines browser audio devices, unidentified USBTMC candidates and the existing virtual output. USB inventory uses the existing Linux sysfs discovery; it does not open an instrument. Selecting a USB candidate hides speaker playback and does not send a command. **Identify instrument** creates the existing independent single-use review and performs only `*IDN?` after approval. A recognized AFG3102 offers **Inspect configuration**, which requires a separate isolated approval, re-identifies the instrument, and issues a fixed set of read-only queries for both channels. The instrument identity is checked against the prior result before presentation. Device selection generation, ownership, timeout, cancellation, bounded replies and descriptor cleanup use the existing USB identification infrastructure. The native worker and JavaScript backend have matching fixed query allowlists and do not admit AFG writes. Inspection reports existing ON state and never changes it. The user must not infer the output is off merely because communication is lost.

A model profile and big-endian definite-block encoder/decoder exist as isolated components. The codec uses the manual's example range and has not been qualified against a physical instrument. A read-only model-specific inspection component is exercised through an injected bounded transport. Its associated protocol double supports read-only inspection, disconnection, malformed replies and timeout; it is **not** the requested complete AFG3102 upload/output simulator and is not exposed as a Play Signal output. Existing generic virtual output has explicit simulated upload/enable and a predicted waveform preview. Its optional downsampling now uses a windowed-sinc low-pass filter; upsampling remains linear. This does not implement AFG3102-specific conversion, calibrated oscilloscope source handling or the complete electrical-fidelity workflow.

The existing USBTMC discovery reports driver binding and access diagnostics. USB bus visibility, a bound USBTMC driver, `/dev/usbtmc*` permissions and successful instrument communication are separate requirements. On Fedora, use the ordinary `node start-servers.js`; no instrument is required to start. If no candidate appears, inspect USB connection and USBTMC driver binding; if access is denied, correct OS device permissions rather than running the application as root. If the isolated review cannot start, check Python 3 and local browser pop-up access. Changes in this working tree are uncommitted and cannot be obtained through `git pull` until included in an authorized update.

## Verification so far

- The normal-startup disposable Brave test `scripts/inst-022-p2-usb-identification-browser.mjs` uses the real toolbar, protected review windows, session implementation, framed exchanges and a synthetic USBTMC byte-stream endpoint. It verifies no opening during discovery/selection, separate approvals, exact AFG3102 recognition, both-channel configuration results, and only query commands. This exercises synthetic replies, not physical compatibility.
- Node tests cover exact model matching, malformed/other identity, binary block bytes and partial blocks, synthetic read-only inspection, timeout/disconnection, isolated authorization, and native-worker query allowlisting. The latter uses disposable local sockets and confirms AFG writes and output enable commands are rejected.
- `scripts/inst-022-audio-browser.mjs` passed the existing speaker and generic simulated-output workflow with muted audio. The explicit downsampling test verifies rejection of above-Nyquist content and preservation of source samples. The existing synthetic DPO2004B browser workflow passed after these changes.
- The fake-microphone stereo and stereo-to-mono Brave journeys both passed acquisition, release, Apply, Save, reopen and muted playback. Further complete model-specific waveform, authorization, lifecycle, fault-injection, browser and deployment qualification remains outstanding. Synthetic results do not establish behavior on Fedora hardware.

## Remaining implementation

Implement and qualify a dedicated protected physical control service with identity and connection-generation binding; independent approvals for upload, electrical settings and activation; verification of both channels and shared edit-memory effects; sample digest and document revision binding; instrument error and completion handling; verified, always-available shutdown and unknown-state reporting. Implement a transport-boundary AFG3102 simulator with documented state, binary uploads, failures, replacement and shutdown faults. Complete model-specific conversion, calibrated sources, review, voltage/time preview, diagnostic export, and the requested end-to-end qualification. Physical writes must remain unavailable until the boundary and tests are complete.

## Future physical acceptance

After these changes are included in an authorized update, discovery and identification can be exercised independently: connect the generator, start Nodevision normally, open a WAV and **View → Play Signal**, refresh outputs, select the USB candidate, click **Identify instrument**, and approve the isolated review. Record the actual model and firmware; no output is enabled by this operation. If it identifies as the original AFG3102, **Inspect configuration** performs a separately approved read-only inspection and displays both output states and settings. If a channel is already ON, the inspection reports it and does not disable it.

Waveform upload with output disabled, independently reviewed electrical output, and eventual DPO2004B measurement are **not ready for physical acceptance**. Perform those later only after the corresponding implementation, safeguards and synthetic qualification are completed and independently reviewed.

## Readiness matrix

| Requirement | Implemented | Simulation verified | Physically verified |
|---|---|---|---|
| USB generator candidate discovery | Yes, generic USBTMC candidate | Yes, browser | No |
| AFG3102 identification | Yes, isolated review | Yes, browser | No |
| Model-specific adapter | Read-only inspection only | Partial | No |
| Configuration inspection | Yes, read-only subset | Yes, browser | No |
| CH1 / CH2 selection for output | No | No | No |
| Waveform conversion / resampling | Generic virtual conversion only; downsampling filtered | Partial, unit | No |
| Voltage / timing calibration | Not integrated with AFG | No | No |
| Electrical waveform preview | Generic virtual output only | Yes, browser | No |
| Binary waveform upload / verification | Codec only, no transfer | Codec unit tests only | No |
| Protected output authorization | No | No | No |
| Output activation / confirmed shutdown | Generic virtual output only | Yes, generic virtual browser | No |
| Diagnostic export | No | No | No |
| Speaker playback preservation | Yes | Yes, muted browser | No |
| Microphone preservation | Existing implementation | Yes, stereo and stereo-to-mono fake-microphone browser journeys | Previously demonstrated separately, not reverified here |
| Oscilloscope preservation | Existing implementation | Yes, simulated browser | Previous identification only; acquisition not physically verified |
| Fedora deployment readiness | Ordinary startup source integration, unpublished | Partial | No |

# INST-0.21 recording integration and qualification

This record is capability-specific and applies to the current uncommitted working tree. The hardware-free tests use generated signals; they do not establish physical-device compatibility, measurement accuracy, operating-system isolation, or production physical authorization.

## Levels

These project-local levels describe evidence, not a certification:

| Level | Evidence required |
| --- | --- |
| Q0 | Design, documented protocol or unverified implementation; limitations identified. |
| Q1 | Deterministic component tests, including relevant invalid-input and lifecycle failures. |
| Q2 | The production editor workflow passes with a DMS-backed simulated adapter and independent saved-data inspection. |
| Q3 | A named operator independently verifies that capability with an authorized physical device, recording exact revision, environment, observations and cleanup. |
| Q4 | A repeatable, reviewed physical deployment and acceptance campaign covers expected operating environments, calibrated reference comparisons, denial, disconnect, recovery and regression; evidence and outstanding limits are recorded. |

Levels apply to the named capability and version, not an entire model or product. Q2 does not imply Q3. Earlier physical observations on another revision do not automatically qualify this working tree.

## Current evidence

| Capability | Level | Evidence and remaining limits |
| --- | --- | --- |
| DMS catalog, channel selection and one-use reviewed recording into ordinary WAV editor | Q2 | Production Chromium exercise uses a disposable workspace and simulated devices, then applies, undoes/redoes, saves, reopens, and reattaches hash-bound metadata. Physical providers are not connected to this ordinary workspace. |
| Tektronix DPO2004B stopped-waveform adapter | Q2 for simulated transfer | The shared adapter receives deterministic USBTMC responses; the editor verifies calibration metadata and saved PCM. The separate trusted host service has fake-transport lifecycle tests. This revision's physical end-to-end WAV-editor path is not available. |
| PortAudio input adapter | Q2 for simulated input | The shared worker-protocol adapter receives in-memory stereo PCM and runs through DMS review and the editor. The trusted native path also has fake-worker tests. Direct physical input through this editor remains disabled. |
| Rigol DHO804 and DHO814 identification and stopped-screen BYTE waveform | Q2 for each simulated model | The reader implements the documented identity, status, source, NORM/BYTE preamble and binary-data queries; both models pass the same simulated editor workflow. It only accepts a zero X reference, at most 1,000 points, and preconfigured NORM/BYTE. WORD/RAW and real USBTMC endpoint binding are not implemented or physically verified. |
| Simulated generator monitor | Q2 for sampled monitoring | The existing synthetic sampled-signal adapter now runs through DMS one-use review and the ordinary editor, including saved PCM verification. It does not implement generator output control; physical generator interfaces are not qualified. |
| Physical-device authorization and deployment for the ordinary WAV editor | Q0 | No trusted production host transport is attached to the editor, and OS/process isolation from authored same-user code is not established by these changes. Do not enable physical devices through the simulated providers. |

## Repeat the hardware-free checks

After the changes are reviewed and committed, check out the latest desired commit, run `git status --short` and record `git rev-parse HEAD`. A dirty checkout is a working-tree test, not a test of that commit alone. From the repository root:

```sh
PYTHONDONTWRITEBYTECODE=1 node --test \
  ApplicationSystem/public/DeviceManagement/SimulatedTekRecordingProvider.test.mjs \
  ApplicationSystem/public/DeviceManagement/SimulatedPortAudioRecordingProvider.test.mjs \
  ApplicationSystem/public/DeviceManagement/SimulatedRigolRecordingProvider.test.mjs \
  ApplicationSystem/public/DeviceManagement/SimulatedGeneratorRecordingProvider.test.mjs \
  ApplicationSystem/public/Instrumentation/RigolDho800Reader.test.mjs \
  ApplicationSystem/public/Instrumentation/RigolDho800AcquisitionAdapter.test.mjs \
  ApplicationSystem/Instrumentation/TekUsbTmcSession.test.mjs \
  scripts/instrumentation/PortAudioTrustedCapture.test.mjs
NV_WAV_REC7_DYNAMIC_TEST=1 PYTHONDONTWRITEBYTECODE=1 node scripts/test-wav-rec7-workspace.mjs
```

The browser test needs Node.js, Chromium, local loopback and a temporary directory; it creates and deletes a disposable workspace. It checks that the WAV workflow does not request a microphone. If a sandbox denies local sockets or browser processes, run it in an appropriate local development environment and record the outcome; a skipped or failed browser run is not a pass.

## Independent physical acceptance

Physical acquisition through the ordinary WAV editor is **not yet available**; there is no honest procedure to mark that integration physically accepted. After a trusted host data plane and its authorization boundary are implemented and reviewed, a separate acceptance must identify the exact build, device and environment; exercise one supervised capture; verify waveform, sample and calibration metadata; export/reattach metadata after reopen; and verify cleanup and revocation.

For independent, operator-invoked **standalone** DPO2004B investigation, follow [DPO2004B independent acceptance](dpo2004b-independent-acceptance.md). It records the revision, checks the selected endpoint and permits a stopped waveform read, with separately confirmed transfer-setting changes if required. For the existing standalone microphone engineering window and its previous physical results, see [native microphone recording](inst-020a-native-recording.md). Those paths require an appropriately trusted local environment and explicit human operation; neither establishes ordinary-editor hardware access. Do not execute physical capture as part of automated tests.

No physical Rigol acquisition procedure is supplied for this implementation: an authorized Rigol USBTMC binding, model/serial validation against that binding, endpoint permissions, device-specific transfer acceptance and calibration checks are still required. The supported commands and limits come from the public [RIGOL DHO800/DHO900 programming guide](https://download.rigol.com/en/Manual/Digital%20Oscilloscope/DHO800/DHO800900_ProgrammingGuide_EN.pdf); actual firmware and hardware behavior remain unverified.

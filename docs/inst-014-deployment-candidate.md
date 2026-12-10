# INST-0.14 deployment preparation

**INST-0.15 update:** A separate physical microphone launcher and deployment gate now exist as an unsigned, unaccepted review candidate. See [the current physical-candidate guide](inst-015-physical-deployment.md). The INST-0.14 status statements below are historical; the physical USBTMC service remains missing, and target isolation, actual Chromium behavior, installation and physical capture remain unverified.

There is **not yet a physical-capable deployment candidate**. The included application and desktop launcher remain simulation-only. The new preflight and signed-release verifier are review tools; neither can authorize a microphone or scope. Existing per-operation microphone review, WAV recording, and explicit export work with fake media in the protected application, but no verified protected physical launcher or authenticated physical broker is connected.

## What is missing

| Category | Required work |
| --- | --- |
| Software | A physical-capable protected launcher and narrowly scoped broker with authenticated transport, reviewed device lifecycle, revocation, cleanup, and no ordinary-workspace access. A signed simulation release is not that software. |
| Administrator configuration | Independently trusted release/key and immutable installation, dedicated identity and private storage, isolated session services, and device-specific policy. No installation or system policy change was performed. |
| Fedora target verification | Verify executable and dependency trust, UID/ACL/mount/process/IPC separation, compositor, portal, PipeWire/WirePlumber, browser and SELinux policy, and cleanup against the actual laptop. The execution environment used for development reported Kali; it is not the target. |
| Supervised hardware acceptance | Henry must explicitly approve and participate in the first microphone test and confirm the oscilloscope model and transport before any instrument access. |

Existing simulation desktop launch continues to run without administrator installation. It does not protect recordings from other code running as the same identity. [Release installation and rollback](instrumentation-release-installation.md) describes the existing simulation-only RPM and the proposed administrator-controlled release procedure. Do not install the unsigned development package as a trusted physical component.

The simulation launcher's one-use loopback launch URL appears in Chromium's process arguments, so a physical deployment must also establish that the ordinary identity cannot obtain or use protected launch credentials. A proposed private-file bootstrap was not retained: a disposable stand-in followed it, but actual Chromium navigation and fetch-metadata behavior could not be verified on this host. Preserve the current origin policy and treat the physical launcher and this exposure as unresolved until a compatible protected design passes supported-host tests.

The transport-neutral IPC foundation now limits concurrent sessions and bounds authentication, closes malformed sessions, and tracks resources adopted by trusted handlers. It aborts work on session closure, disposes adopted resources, refuses new connections during cleanup and fails closed after unconfirmed cleanup or a timed-out authentication. A resource adopted after cleanup also faults the foundation; trusted handlers must register resources immediately and must not create detached operations or retain unregistered resources. These contracts cannot force uncooperative code or prove operating-system cleanup. Fake Tek reader tests exercise both a completed acquisition and cancellation during a stalled read. This is a building block, not an authenticated physical service: its callbacks and principal are supplied by trusted host code, cleanup state is in memory, and the status-only socket creates separate worker processes. A physical broker still needs a reviewed, persistent cross-process admission and failure policy, independently authenticated transport, endpoint and user-approval binding, device-specific policy and its own adversarial acceptance tests. It must not treat an in-memory cleanup result or a process restart as evidence that an OS resource is safe.

## Review package and tests

The simulation release contains this document, the [Fedora administrator checklist](inst-014-fedora-review-checklist.md), [browser acceptance commands](inst-014-browser-acceptance.md), installation and rollback guidance, the status-only unit and identity/storage templates, preflight and verification modules, and the existing simulation application. From a source checkout with build dependencies and RPM build tools installed, prepare new unprivileged staging directories:

```sh
node scripts/build-instrumentation-release.mjs /tmp/nodevision-inst014-review
node scripts/verify-instrumentation-release.mjs /tmp/nodevision-inst014-review
node scripts/build-instrumentation-rpm.mjs /tmp/nodevision-inst014-rpm
rpm -qpl /tmp/nodevision-inst014-rpm/*.rpm
rpm -qp --scripts /tmp/nodevision-inst014-rpm/*.rpm
```

The builder verifies the extracted RPM contents and refuses unexpected scriptlets or payload paths. The staged release and RPM are separately built and have separately generated manifests. Both are unsigned development artifacts; neither installs an account, service, permission or policy. An administrator must independently review and authenticate a release before any installation. The package is a **simulation and deployment-review package**, not the missing physical-capable deployment.

Selected non-browser checks, run from the source checkout on a host permitting local sockets and disposable child processes:

```sh
node --test ApplicationSystem/Instrumentation/deployment/ProtectedIpcSession.test.mjs \
  ApplicationSystem/Instrumentation/deployment/ProtectedIpcSocket.test.mjs \
  ApplicationSystem/Instrumentation/TekUsbTmcSession.test.mjs \
  ApplicationSystem/Instrumentation/FakeUsbTmcBroker.test.mjs \
  ApplicationSystem/Instrumentation/LinuxUsbTmcFdBackend.test.mjs \
  ApplicationSystem/Instrumentation/deployment/ReleaseBuilder.test.mjs \
  ApplicationSystem/Instrumentation/deployment/SignedReleaseVerifier.test.mjs \
  ApplicationSystem/Instrumentation/deployment/FedoraPreflight.test.mjs
```

These use test credentials and fake streams, not a real cross-identity broker or physical instrument. Record failures and environmental limitations; no synthetic result establishes hardware acceptance.

## Read-only Fedora preflight

From a reviewed source checkout or an independently verified staged release, run as the account whose session is being examined:

```sh
node ApplicationSystem/Instrumentation/deployment/FedoraPreflight.mjs
node ApplicationSystem/Instrumentation/deployment/FedoraPreflight.mjs --release /absolute/path/to/staged-release
```

The commands report OS metadata, kernel, executable presence in fixed locations, session type, private runtime/socket observations, SELinux state where visible, and optional simulation-release consistency and ownership observations. They do not enumerate, open, or request permission for devices. A binary's presence, an environment variable, a socket mode, or an absent SELinux filesystem does not establish a protected session. Run the report separately in the eventual dedicated session and interpret errors or unavailable observations as unresolved. Its `physicalEligible` field is always `false`.

## Independently anchored signature check

An independent release authority may sign the exact bytes of `manifest.json` with an Ed25519 private key. Obtain the public key and the SHA-256 fingerprint of its DER SubjectPublicKeyInfo through an independent trusted channel; the signature is a separate 64-byte raw file. Supply regular files, not symbolic links, for the key, signature and manifest. Keep private signing keys out of the workspace and deployment. The verifier must itself come from a previously trusted and independently reviewed installation, not from the unverified release it is asked to inspect:

```sh
/usr/bin/node /path/to/independently-trusted/SignedReleaseVerifier.mjs \
  /absolute/path/to/staged-release /trusted/public-key.pem /path/to/manifest.sig PINNED_PUBLIC_KEY_SHA256
```

The module requires its reviewed sibling `ReleaseVerifier.mjs`. It verifies the signature against the supplied fingerprint and checks the simulation release file list and hashes. A valid signature means that key signed those manifest bytes; the fingerprint is meaningful only if independently authenticated. Path-based checks are not an atomic snapshot and files or dependencies can change during or after checking. This tool does not verify ACLs, mounts, executable dependencies, target isolation, or hardware policy and cannot open the physical gate. The repository supplies no production signing key or trusted signature.

## First supervised microphone acceptance

Do not run these steps until the physical-candidate implementation and isolation requirements have passed independent review and Fedora acceptance. The fixed candidate launch command and prerequisite session-bound review are in [the current physical-candidate guide](inst-015-physical-deployment.md).

1. **Henry and administrator:** review and approve the candidate, signing identity, deployment, device scope, export path, rollback and removal plan. The administrator installs only the independently authenticated and reviewed release using the approved procedure; verify no unreviewed service, permission, group or policy changes were introduced.
2. **Administrator and Henry:** run the preflight in the intended protected identity, perform the distinct-identity canary and desktop/audio/IPC negative tests, and confirm target Fedora/SELinux and device-specific policy. Stop on a failed or inconclusive boundary check.
3. **Henry, present at the laptop:** launch the accepted protected application. Enroll and select the actual laptop microphone, explicitly grant browser access and the separate recording review, and check endpoint, channel arrangement, rate and processing settings.
4. **Henry:** record approximately five seconds of speech, Stop, confirm track/graph cleanup, inspect the waveform, Apply, Save, close and reopen. Listen in the protected session using the normal explicit playback controls.
5. **Henry:** explicitly export the WAV and matching metadata to an approved location. Inspect the selected exported file independently:

   ```sh
   python3 -c 'import sys,wave; w=wave.open(sys.argv[1],"rb"); print("channels:",w.getnchannels(),"rate:",w.getframerate(),"frames:",w.getnframes(),"seconds:",w.getnframes()/w.getframerate()); w.close()' /path/to/exported-recording.wav
   ```

6. **Henry:** revoke device authorization, confirm device release and verify a new acquisition needs a new approval. Stop if cleanup is uncertain, the endpoint differs, sound is missing, or the result is otherwise unexpected. Fake-media zero intervals do not by themselves establish physical failure; investigate any actual gap against the known speech and input conditions.

## Oscilloscope information and later acceptance

Before preparing an instrument-specific acceptance, Henry should identify the manufacturer, exact model, installed interface and intended connection (for example USBTMC or a documented alternative), and whether the selected source can be configured for a stopped, binary Y-format read. Record the actual identification and serial privately during the supervised procedure; do not assume the candidate DPO2004B or a transport from a device-node name. Compare the model's official programmer documentation and current read-only query allowlist before attempting a connection.

The trusted-only `TekUsbTmcAcquisitionAdapter.mjs` now connects the existing Tek session and reader to the existing reviewed sampled-signal service. Its fake tests require separate service-principal connection/inspection/acquisition grants and a one-use consumer review, bind the canonical device and channel, reject a mismatched preamble and test cancellation, revocation and cleanup. Its scope handoff supplies the existing conversion model with the calibrated engineering waveform, raw codes, instrument identity, timing and acquisition count. Raw capture access requires the trusted host to supply its completed acquisition and requires current service authorization and confirmed cleanup. The adapter is not wired to a physical broker or UI and does not enable the gated descriptor opener. Actual instrument configuration and how reviewed timing is presented remain to be implemented.

After the physical broker and endpoint binding are accepted, a supervised first test must review connection and per-channel acquisition, compare a short known waveform and its raw values, voltage calibration, sample interval, origin and trigger relationship against the instrument and an independent reference, explicitly choose voltage scaling and any resampling, then save/reopen and export matching metadata. Do not infer a shared acquisition from matching timestamps. Stop on identity, timing, calibration, disconnect or cleanup uncertainty. No physical output control is part of this candidate.

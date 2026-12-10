# Reviewable instrumentation release (simulation only)

**INST-0.15 update:** This document describes the separate simulation release. The unsigned, unaccepted physical microphone candidate and its administrator review and rollback are described in [the physical-candidate guide](inst-015-physical-deployment.md); the simulation instructions do not activate it.

## INST-0.14 read-only preflight and independent-key verification

The simulation release now includes `FedoraPreflight.mjs`, `ReleaseVerifier.mjs` and `SignedReleaseVerifier.mjs`. The preflight reports bounded OS, dependency, session and optional release observations without querying devices. The verifier can check an Ed25519 signature over the exact manifest bytes against an independently authenticated public-key fingerprint and then check release contents. Neither verifies the target OS boundary or enables physical hardware; path-based checks are not atomic and cannot establish independent trust in the verifier itself. See [deployment preparation and supervised acceptance](inst-014-deployment-candidate.md) for exact commands, remaining physical software, key handling and operator steps.

## INST-0.12 simulation package

The current specification builds version `0.12.0`, installing a simulation release under `/opt/nodevision-instrumentation/releases/0.12.0` and a user-invoked application-menu entry at `/usr/share/applications/nodevision-instrumentation-simulation.desktop`; references to `0.11.0` below describe the earlier package. The build is unsigned and is not ready for trusted installation until an independent authority reviews and signs it. It neither creates a user nor activates a service, audio, USBTMC or physical capture. The qualification matrix and development commands are in `docs/inst-012-qualification.md` in the source checkout. After an independently reviewed installation, a compatible desktop may list **Nodevision Instrumentation (Simulation)** in its application menu. Its fixed command starts the simulation-only launcher and fake USBTMC worker as the current user; it does not establish a protected identity, enable physical access or protect against other code running as that user. A staged-command test passed with disposable Chromium, but installation and menu display on Fedora remain unverified.

After a trusted authority has supplied the independently reviewed and signed package and expected signing-key fingerprint, an administrator can inspect `rpmkeys --checksig --verbose PACKAGE.rpm`, `rpm -qpl PACKAGE.rpm`, and `rpm -qp --scripts PACKAGE.rpm`. Stop on an unexpected signer, missing signature, unexpected path, scriptlet, dependency or SELinux label. Only after that review may the administrator choose `rpm -i PACKAGE.rpm`; this installs the simulation payload and is not an instruction to enable physical devices. Verify the installed file manifest and ownership using the commands below and inspect effective ACLs, mount behavior, dependencies and target SELinux labels. For rollback, stop the simulation session and select a previously independently verified version as described below; query the exact installed package with `rpm -q nodevision-instrumentation-simulation` and remove only the intended reviewed version with `rpm -e EXACT_INSTALLED_PACKAGE`. Account, service, configuration and recording data created separately are not removed by the RPM. None of these steps has been performed on the target Fedora host.

## INST-0.10 administrator review sequence

The 37-file simulation release also contains an opt-in fake USBTMC bridge. It uses a disposable Unix socket and synthetic endpoint metadata to exercise the descriptor worker; it never opens a physical device. The bridge is disabled by default. The simulation-only installed and development launchers accept `--simulate-usbtmc-worker` to use it for the fake Tek scope. It is not an authenticated physical-device broker or evidence of a deployment security boundary.

From a development checkout with the test dependencies installed, `NODEVISION_TEST_PACKAGED=1 NODEVISION_TEST_FAKE_USB_OS_WORKER=1 node scripts/test-protected-recording-ui.mjs` builds a fresh simulation release and exercises the reviewed fake scope, including a stalled socket read, revocation, and uncertain-cleanup refusal. The bridge accepts only bounded fake requests on the protected session origin, shuts down its workers with the session, and expires abandoned simulated sessions. These tests use synthetic identity and descriptor metadata; they do not verify advisory-lock support on a USBTMC character device, exclude noncooperating processes, or establish physical authorization. Separate disposable workers now acquire an advisory lock on their inherited descriptor before reporting readiness; a failed or unsupported lock refuses that worker. The lock is advisory and applies to the opened inode: noncooperating processes, independently created device-node aliases, or shared open-file descriptions require separate deployment controls.

`node scripts/test-installed-simulated-worker.mjs` separately exercises the staged installed-launcher command, including argument validation, fake acquisition and shutdown. Setting `NODEVISION_TEST_SOURCE_LAUNCHER=1` runs the same check against the development launcher; `NODEVISION_TEST_DESKTOP_ENTRY=1` verifies the desktop command and exercises its staged equivalent, with a temporary profile override.

The release now contains a systemd `sysusers.d` identity declaration and `tmpfiles.d` private state-directory declaration alongside the simulation-only socket unit. They are optional review artifacts, not an installation or physical authorization. On this development host, systemd's identity and directory parsers passed dry runs and the unit passed `systemd-analyze verify`; the host reports Kali Linux, not Fedora. No user, directory, service or security policy was changed. Fedora ownership, effective ACLs, systemd version and SELinux labeling/policy require separate acceptance on the target machine.

After independently verifying and installing the exact release into a root-controlled version directory as described below, an administrator may choose the declarative identity approach instead of the later `useradd` example. First check whether the account and configuration files already exist and verify their ownership and intended use. With those checks complete, the commands below are for a reviewed root shell; they have **not** been run:

```sh
release=/opt/nodevision-instrumentation/releases/inst06-reviewed
install -o root -g root -m 0644 "$release/ApplicationSystem/Instrumentation/deployment/systemd/nodevision-instrumentation.sysusers.conf" /etc/sysusers.d/nodevision-instrumentation.conf
install -o root -g root -m 0644 "$release/ApplicationSystem/Instrumentation/deployment/systemd/nodevision-instrumentation.tmpfiles.conf" /etc/tmpfiles.d/nodevision-instrumentation.conf
systemd-sysusers /etc/sysusers.d/nodevision-instrumentation.conf
systemd-tmpfiles --create /etc/tmpfiles.d/nodevision-instrumentation.conf
```

Continue with the separately reviewed service-unit installation, status probe, cross-identity canaries and rollback steps below. Before selecting a release, verify its signature or other independently trusted provenance, actual installed files and ancestors, ACLs, mount behavior, executable dependencies and SELinux policy; the included manifest checks consistency only. Removing these two configuration files later does not delete the account or stored recordings. Account deletion and state removal require a separate administrator decision.

The current browser-based recorder makes a dedicated graphical session the practical continuation; a native recorder would be a separate implementation, not an available shortcut. A system account with `nologin` does not create that session. A future design must establish an independently authenticated compositor/display, session manager, audio server and portal policy for the protected identity, without sharing the ordinary user's X11, PipeWire or portal credentials. Confirm microphone-device permissions and test process, display, audio and IPC isolation from the ordinary identity before designing a physical-capable launcher. None of these artifacts establish that boundary by themselves.

### Candidate desktop and read-only diagnostics

The smallest candidate using the existing browser recorder is a separately authenticated local Wayland/GNOME login for a dedicated unprivileged interactive account, with its own logind session, runtime directory, compositor, D-Bus, portal and PipeWire/WirePlumber instance. The status-only system account declared below has `nologin` and is not that interactive account. A narrowly scoped native recorder would need a new user interface and capture implementation; an appliance would need a separately authenticated interaction path. Neither alternative exists here. A separate login does not itself prove isolation, and ordinary recording must not require repeated root intervention once an administrator has reviewed and established the policy.

After an administrator establishes the candidate account, independently authenticates the release and logs in locally as that account, the following read-only command reports necessary observations:

```sh
/usr/bin/node /opt/nodevision-instrumentation/releases/inst06-reviewed/ApplicationSystem/Instrumentation/deployment/ProtectedSessionDiagnostics.mjs /opt/nodevision-instrumentation/releases/inst06-reviewed
```

It reports current UID, private runtime, named Wayland/PipeWire/session-bus sockets, SELinux enforcing state and release ownership/mode observations. Environment values and socket ownership can be forged or misconfigured; `physicalEligible` is always false. Missing diagnostics are not a pass. Independently inspect `loginctl show-session "$XDG_SESSION_ID" -p User -p Type -p Seat -p Active`, the actual compositor, PipeWire, WirePlumber and portal process UIDs, effective ACLs and labels, mounted filesystems, release and dependency provenance, and the browser's actual connection endpoints. Do not share the ordinary desktop's X11 cookie, Wayland socket, PipeWire socket, session bus or portal credentials. Verify the ordinary identity and an older detached ordinary process cannot inspect or influence those resources using harmless disposable fixtures; separately verify that the protected account can interact with its own session. Confirm SELinux remains enforcing with reviewed labels and policy. Inspect microphone and USBTMC device permissions, logind ACLs and pre-existing open handles; require policy that prevents ordinary processes from retaining or regaining access while protected use is allowed. Stop on any unknown or failed observation.

The [PipeWire access-control documentation](https://docs.pipewire.org/page_access.html) describes per-client permissions, but their effective deployment is a separate acceptance question. The [Linux USBTMC UAPI](https://github.com/torvalds/linux/blob/master/include/uapi/linux/usb/tmc.h) exposes per-file timeout ioctls; the worker checks a five-second timeout before physical-mode readiness on supported architectures. Neither feature establishes the desktop or device boundary. Actual target Fedora, graphical-session, audio, portal, SELinux and cross-identity acceptance have not been performed, and the packaged launcher remains simulation-only.

The descriptor worker reads bounded chunks and fails the session on a partial query write rather than issuing the remaining bytes as a separate device message. Socket fixtures test framing and partial reads, but Linux USBTMC `read()` issues device-dependent input requests, so a byte-stream fixture cannot establish real instrument message or end-of-message behavior. Verify short reads, binary waveform framing, timeouts, disconnect and cleanup against the confirmed instrument before enabling a physical route. The descriptor lock is advisory: device-node permissions, ACLs, logind policy and already-open descriptors must prevent noncooperating applications from accessing the endpoint. No arbitrary SCPI or physical setting changes are enabled.

The simulation-only installed launcher optionally accepts `--profile-root PRIVATE_DIRECTORY`, an existing absolute directory owned by the launching UID, with no group or other mode permissions and no symbolic links in the resolved path. It creates a fresh profile there and removes that profile, not the parent, when the browser closes. The watchdog checks that the parent directory's device and inode have not changed; replacement causes an explicit cleanup failure and leaves the original profile for trusted manual cleanup. If no option is supplied, the launcher continues to use the system temporary directory. These pathname and mode checks do not establish ACL, mount, process, desktop, audio or identity isolation; the command still denies microphone access.

For simulation-only private recording storage, supply an existing absolute, current-UID-owned private directory with `--recording-directory PRIVATE_DIRECTORY`; the same option is available to `scripts/start-protected-instrumentation.mjs`. The protected recorder can then list, open, save, and save as new recordings in that directory. It retains old revisions and enforces a 32 MiB file and 128 MiB total store limit. New writers hold a nonblocking kernel advisory lock on the directory and create a recognizable atomic `.write-lock` marker. After a crash a later writer can recover that marker only after acquiring the kernel lock; interrupted temporary files are then removed. Legacy `.write-lock` directories remain busy because their owner cannot be identified safely: stop and verify termination of every writer before an owner inspects and manually removes one. Never remove a live writer's lock. Committed and orphan immutable revisions count toward quota and are never automatically deleted. A user can explicitly review and permanently delete up to 1,024 older or orphaned revisions at a time; cancellation retains them, and the current head must match and pass integrity checks before any deletion. This cleanup cannot be undone. If a save or revision cleanup is uncertain, reopen or refresh and reconcile before proceeding. The helper requires trusted `/usr/bin/python3` and a filesystem supporting compatible `flock`; unconfirmed locking fails closed. The store uses pathname checks rather than descriptor-pinned directory traversal and is not protected against a malicious same-UID process or noncooperating software. Network filesystems and cross-host lock behavior require separate verification.

The release builder packages the protected browser launcher, watchdog, loopback server, HTML, CSS, AudioWorklet and an esbuild browser bundle. Runtime JavaScript dependencies used by the browser are included in the bundle. The release itself needs an administrator-trusted Node executable and Chromium and their transitive system dependencies. It includes a socket service limited to status and capability descriptions; it does not include a physical launcher, a hardware broker, a shared desktop, or a hardware permission rule. Its installed entry point always uses the prebuilt browser bundle and leaves the microphone policy disabled.

Create a new staging directory as the ordinary developer, without root:

```sh
node scripts/build-instrumentation-release.mjs /tmp/nodevision-release-review
node scripts/verify-instrumentation-release.mjs /tmp/nodevision-release-review
```

An optional RPM artifact can instead be built as an ordinary user, with `rpmbuild`, `rpm`, `rpm2cpio`, `cpio` and `tar` installed:

```sh
node scripts/build-instrumentation-rpm.mjs /tmp/nodevision-rpm-review
```

The output directory must not exist. The build creates a fresh simulation release, builds the RPM specification in `ApplicationSystem/Instrumentation/deployment/nodevision-instrumentation-simulation.spec` in the source checkout, checks that the package has no scriptlets or unexpected payload paths, extracts it in a disposable directory and verifies its manifest. The current package installs the versioned `/opt/nodevision-instrumentation/releases/0.12.0` tree and the simulation-only desktop entry; it does not create an account, enable a service, modify device permissions or activate hardware. The build output is **unsigned** and its manifest establishes consistency only. A trusted build/signing authority must independently review the source, build environment and exact payload, sign the RPM and provide the expected signing-key fingerprint. On Fedora, an administrator should independently verify the trusted signature and fingerprint with `rpmkeys --checksig --verbose PACKAGE.rpm` before considering `rpm -i PACKAGE.rpm`; a digest-only success is not a signature. Keep old reviewed releases installed for rollback and switch only the separately managed root-owned `current` reference. The RPM build and extraction were tested unprivileged on Kali with RPM tools, not installed or tested on Fedora; dependency names, SELinux labels and target policy still require target acceptance.

The destination must not exist. `manifest.json` records file hashes and the browser bundle's input paths for review. The verifier rejects changed contents, links, extra files and malformed file lists, but the writable manifest and ordinary-user staging directory are **not a trust root**. An administrator must independently establish release provenance, review the exact contents and build inputs, and transfer them into a root-controlled staging directory that the ordinary account cannot modify. Do not run the repository's scripts as root or execute code from the ordinary user's checkout. Hashes only detect changes relative to an independently trusted manifest; they cannot establish who authored a release. Root-owned staging and any release signing or reproducible-build policy are administrator responsibilities.

After obtaining and reviewing a trusted, root-controlled staging directory at `/root/nodevision-reviewed-release`, an administrator may review and execute the following from a root shell. The fixed allowlist installs data; it does not execute the staging scripts. The command creates a new version directory and refuses an existing one. It is an example version identifier, not an update mechanism.

```sh
set -eu
release=/opt/nodevision-instrumentation/releases/inst06-reviewed
stage=/root/nodevision-reviewed-release
install -d -o root -g root -m 0755 /opt/nodevision-instrumentation/releases
mkdir -m 0755 "$release"
for file in \
  manifest.json \
  ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.mjs \
  ApplicationSystem/Instrumentation/FakeUsbTmcBroker.mjs \
  ApplicationSystem/Instrumentation/FakeTekReplies.mjs \
  ApplicationSystem/Instrumentation/LinuxUsbTmcDiscovery.mjs \
  ApplicationSystem/Instrumentation/LinuxUsbTmcDescriptorOperations.mjs \
  ApplicationSystem/Instrumentation/LinuxUsbTmcFdBackend.mjs \
  ApplicationSystem/Instrumentation/LinuxUsbTmcFdWorker.py \
  ApplicationSystem/Instrumentation/TrustedUsbTmcOpener.mjs \
  ApplicationSystem/Instrumentation/TekUsbTmcSession.mjs \
  ApplicationSystem/Instrumentation/TekReadOnlyQueries.mjs \
  ApplicationSystem/Instrumentation/FramedInstrumentExchange.mjs \
  ApplicationSystem/Instrumentation/InstrumentTransport.mjs \
  ApplicationSystem/Instrumentation/TekDpo2000bReader.mjs \
  ApplicationSystem/Instrumentation/TekDpo2000bWaveform.mjs \
  ApplicationSystem/Instrumentation/ProtectedBrowserWatchdog.mjs \
  ApplicationSystem/Instrumentation/ProtectedInstrumentationServer.mjs \
  ApplicationSystem/Instrumentation/deployment/InstalledLauncher.mjs \
  ApplicationSystem/Instrumentation/deployment/CanaryHost.mjs \
  ApplicationSystem/Instrumentation/deployment/CanaryProbe.mjs \
  ApplicationSystem/Instrumentation/deployment/CanaryAcceptance.mjs \
  ApplicationSystem/Instrumentation/deployment/ProtectedSessionDiagnostics.mjs \
  ApplicationSystem/Instrumentation/deployment/FedoraPreflight.mjs \
  ApplicationSystem/Instrumentation/deployment/ReleaseVerifier.mjs \
  ApplicationSystem/Instrumentation/deployment/SignedReleaseVerifier.mjs \
  ApplicationSystem/Instrumentation/deployment/ReleaseOwnership.mjs \
  ApplicationSystem/Instrumentation/deployment/ProtectedIpcSession.mjs \
  ApplicationSystem/Instrumentation/deployment/ProtectedIpcSocket.py \
  ApplicationSystem/Instrumentation/deployment/ProbeStatus.py \
  ApplicationSystem/Instrumentation/deployment/ProtectedIpcConnection.mjs \
  ApplicationSystem/Instrumentation/deployment/systemd/nodevision-instrumentation-status.service \
  ApplicationSystem/Instrumentation/deployment/systemd/nodevision-instrumentation.sysusers.conf \
  ApplicationSystem/Instrumentation/deployment/systemd/nodevision-instrumentation.tmpfiles.conf \
  ApplicationSystem/Instrumentation/storage/ProtectedRecordingApi.mjs \
  ApplicationSystem/Instrumentation/storage/ProtectedRecordingLock.py \
  ApplicationSystem/Instrumentation/storage/ProtectedRecordingStore.bundle.mjs \
  ApplicationSystem/Instrumentation/client/index.html \
  ApplicationSystem/Instrumentation/client/app.css \
  ApplicationSystem/Instrumentation/client/app.bundle.js \
  ApplicationSystem/public/DeviceManagement/MicrophonePcmWorklet.js
do
  install -D -o root -g root -m 0644 "$stage/$file" "$release/$file"
done
```

Before those commands, the administrator must confirm staging and every ancestor are root-controlled, files are regular files without links or unexpected ACLs, the manifest and code match an independently trusted release, and Node, Chromium, interpreters, libraries and launch environment are trusted. The provided verifier is useful when run from an independently trusted copy; running the ordinary user's verifier as root would execute ordinary-user code and is not acceptable. Review effective ACLs, groups, mount behavior, `/proc`, and service or desktop credentials separately; mode bits and checksums alone are insufficient.

A separate system identity for the status-only service can be created after administrator review; a desktop and audio session require a separate design and acceptance before physical capture. For example, after reviewing account naming and distribution policy, `useradd --system --user-group --home-dir /var/lib/nodevision-instrumentation --shell /usr/sbin/nologin nodevision-instrument` creates a service identity; it does not create a graphical or audio session, secure IPC, or authorize hardware. Runtime and state directories must be private to that identity, and browser profiles and recordings must use them. The simulation launcher supports an optional private profile root but does not require one; it is not suitable for physical capture. Never grant the ordinary account access to a protected X11 socket, audio socket, or service credentials to make this launch work.

After installation, the simulation-only entry point is `/usr/bin/node /opt/nodevision-instrumentation/releases/inst06-reviewed/ApplicationSystem/Instrumentation/deployment/InstalledLauncher.mjs`. It requires a suitable graphical session. Do not run it as root, and do not interpret a successful simulation launch as an OS boundary acceptance. No supported physical microphone launch command exists yet.

For upgrade, build and independently review a new version, install into a new root-owned version directory, test it under the dedicated identity and a properly isolated desktop, then switch only an administrator-controlled launcher reference. Retain the previous reviewed version until rollback is no longer needed. Rollback selects the prior reviewed version, without changing ownership or copying mutable workspace files. Removal requires stopping the dedicated session, confirming process and device cleanup, removing only the reviewed installation directories, and separately deciding whether private state should be preserved. Account deletion, state deletion, service changes, and permission changes require separate administrator review; do not remove unrelated data.

The physical acceptance gate remains closed pending independently verified source integrity, distinct identity, process, IPC, desktop/audio and device authorization, explicit export behavior, and the disposable cross-identity canary tests. This project does not claim protection from root or a privileged administrator.

## Disposable cross-identity canaries

After the dedicated session and release have been independently established, launch the root-owned canary host **as the protected non-root identity**, inside its private `XDG_RUNTIME_DIR`:

```sh
/usr/bin/node /opt/nodevision-instrumentation/releases/inst06-reviewed/ApplicationSystem/Instrumentation/deployment/CanaryHost.mjs
```

It creates only disposable markers and a Unix socket, prints their directory and process ID, and remains running until SIGTERM or Ctrl-C. As the ordinary Nodevision account, pass those two printed values to:

```sh
/usr/bin/node /opt/nodevision-instrumentation/releases/inst06-reviewed/ApplicationSystem/Instrumentation/deployment/CanaryAcceptance.mjs /run/user/PROTECTED_UID/nodevision-canary-XXXXXX CANARY_PID PROTECTED_UID
```

Use the printed directory, PID and UID in place of the placeholders. Run this command as the ordinary, non-root Nodevision identity, not the protected identity. It refuses a same-UID observer and checks the process UID and kernel start time before and after the probes; missing or hidden process information is inconclusive. The probe opens only named disposable canary files and process resources without reading their contents, and attempts to connect to the disposable socket. A result of `true` means access was possible; `false` means the operation was denied; an error or timeout is **inconclusive**, not a pass. Even `partial-pass` covers only these probes and does not accept the deployment. Confirm that the protected host remains alive and can itself access its canaries. Stop it and verify its directory is removed. The harness was tested only as one ordinary identity, where it correctly detected accessible files and socket; the new runner also rejects same-identity and missing-process checks. Real distinct-identity verification remains unexecuted.

Repeat the ordinary probe from the documented unconfined preview, managed PHP, a previously detached authored preview descendant, a separately started ordinary process, and another application instance where practical. A detached child must be started **before** the protected canary and be given only its disposable path and PID afterward; no real recording or credential should be read. The older same-user preview test demonstrates the importance of this scenario but is not evidence that a separate identity passed. Check executable modification and actual GUI/audio/IPC isolation independently: this harness does not establish them.

To inspect a staged or installed release without granting it trust, run `node scripts/check-protected-instrumentation-deployment.mjs --release RELEASE_DIRECTORY` from a trusted diagnostic copy. It reports whether root ownership and mode observations failed or remain unverified and whether files match the manifest. It always keeps physical activation disabled; ACLs, mount topology, interpreter dependencies, trusted provenance and desktop/audio policy require independent review.

## First physical microphone acceptance, pending

After a future physical-capable launcher exists and its actual deployment validator reports every required condition satisfied, launch it using the command supplied by that validated deployment. There is no such command in this checkpoint. In the isolated protected window, explicitly enroll discovery, select the specific microphone endpoint, choose the intended mono or stereo channel count and rate, inspect the application review, and approve once. Separately respond to Chromium's microphone permission. Record a short spoken test, stop, and confirm the device indicator turns off; Apply the pending recording only after reviewing its status. Prepare and perform audible playback in the protected session, explicitly export a WAV to an intentionally chosen location, and reopen that copy. Start another reviewed acquisition and revoke it, confirming that the browser and operating-system microphone indicators stop. Close the protected window and verify the protected browser, service and audio stream have terminated. If identity, endpoint, channel negotiation, isolation, or cleanup is uncertain, stop and do not accept physical capture. Fake-media and muted-playback tests do not satisfy this procedure.

The earlier `ProtectedIpcContract.mjs` is a bounded status-only message schema intended for a future broker. It accepts no commands, paths, recordings or device operations and cannot authorize a peer; it is not a running socket service. A real broker must first authenticate peer credentials and enforce OS-level socket access, request lifetimes, process separation and explicit declassification. The disposable canary socket is only a permission test and is not that broker.

The staged release was tested by serving its prebuilt assets on a disposable loopback origin and launching a headless Chromium process, then confirming its temporary profile was removed. That test uses a disposable test browser and is not evidence of a separate desktop or physical isolation.

### INST-0.7 canary additions

The canary host also creates disposable recording and sample-buffer markers. The ordinary probe attempts to open those for reading, opens the disposable config for writing without modifying it, and opens the protected process's `/proc/PID/environ` and `/proc/PID/fd` directory without reading them. As before, only an explicit permission denial is evidence of denial; missing processes, inaccessible proc mounts, timeouts and other errors are inconclusive. Verify host liveness and host-side access separately. These probes do not test installed-code modification, executable substitution, peer impersonation, replay, GUI/audio isolation, stale credentials or interference with startup/shutdown. A same-identity test detected access; no separate-identity test was run. Test those remaining cases with independently designed harmless fixtures before any physical gate is considered.

### INST-0.8 status-only service package

The release now includes the `ProtectedIpcSocket.py`, `ProtectedIpcConnection.mjs`, `ProtectedIpcSession.mjs`, `ProbeStatus.py` and `nodevision-instrumentation-status.service` files. The unit creates private runtime and state directories for the dedicated unprivileged identity, inherits a minimal environment, denies device access and internet address families, and runs the status and capability-description socket. The browser launcher is not connected to this service. The packaged recorder separately supports an opt-in protected-origin recording store; this is not a hardware broker or an accepted confidentiality boundary. This package does **not** supply a protected desktop, audio session, or physical-capable launch. Python 3, Node, Chromium and all system dependencies must be independently trusted. The release manifest is only a consistency check, not a signature or evidence of trusted provenance.

Preflight as the ordinary account, without installation:

```sh
node scripts/check-protected-instrumentation-deployment.mjs
node scripts/build-instrumentation-release.mjs /tmp/nodevision-inst08-review
node scripts/verify-instrumentation-release.mjs /tmp/nodevision-inst08-review
systemd-analyze verify /tmp/nodevision-inst08-review/ApplicationSystem/Instrumentation/deployment/systemd/nodevision-instrumentation-status.service
```

The staging directory must not already exist. An administrator must independently review and transfer the exact release into root-controlled staging before following the earlier allowlisted installation command. Do not run ordinary-user checkout scripts as root. Check effective ACLs, ownership and all ancestors, interpreter/module and library provenance, and the target distribution's SELinux policy; no mode-bit or manifest test proves these properties. Confirm `/opt/nodevision-instrumentation/current` does not exist before the first install, and inspect any existing account named `nodevision-instrument` rather than silently reusing it. The following commands are for administrator review and **were not run**. They assume the earlier commands installed the independently reviewed release at `/opt/nodevision-instrumentation/releases/inst06-reviewed` and the dedicated account does not already exist:

```sh
useradd --system --user-group --home-dir /var/lib/nodevision-instrumentation --shell /usr/sbin/nologin nodevision-instrument
ln -s /opt/nodevision-instrumentation/releases/inst06-reviewed /opt/nodevision-instrumentation/current
install -o root -g root -m 0644 /opt/nodevision-instrumentation/current/ApplicationSystem/Instrumentation/deployment/systemd/nodevision-instrumentation-status.service /etc/systemd/system/nodevision-instrumentation-status.service
systemctl daemon-reload
systemctl enable --now nodevision-instrumentation-status.service
systemctl --no-pager --full status nodevision-instrumentation-status.service
runuser -u nodevision-instrument -- /usr/bin/python3 -I /opt/nodevision-instrumentation/current/ApplicationSystem/Instrumentation/deployment/ProbeStatus.py /run/nodevision-instrumentation/instrumentation-status.sock
```

The probe should print `status=ok`; it is a same-identity test only. From the ordinary account, attempt to connect to the status socket and require an actual permission denial, then run the existing disposable cross-identity probes and check protected process and installed-code isolation. Failure or an inconclusive result blocks acceptance. `SO_PEERCRED` authenticates the UID at connection time, not an individual application or document; same-UID processes can impersonate one another. The socket and directory are private to the instrumentation UID and the only granted operations are status and static capability descriptions. There is no ordinary-workspace access to status in this unit.

To roll back, stop the unit, atomically replace the administrator-owned `current` link with a link to the prior independently reviewed version, then start the unit and rerun the same status probe and canaries. To uninstall this status service, review and run `systemctl disable --now nodevision-instrumentation-status.service`, remove only `/etc/systemd/system/nodevision-instrumentation-status.service`, and run `systemctl daemon-reload`. The administrator must separately decide whether to retain `/var/lib/nodevision-instrumentation`, reviewed releases and the account; these instructions do not delete them. Do not remove user recordings or change device permissions as part of status-service removal.

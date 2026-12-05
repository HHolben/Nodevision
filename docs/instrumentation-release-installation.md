# Reviewable instrumentation release (simulation only)

The simulation-only installed launcher optionally accepts `--profile-root PRIVATE_DIRECTORY`, an existing absolute directory owned by the launching UID, with no group or other mode permissions and no symbolic links in the resolved path. It creates a fresh profile there and removes that profile, not the parent, when the browser closes. The watchdog checks that the parent directory's device and inode have not changed; replacement causes an explicit cleanup failure and leaves the original profile for trusted manual cleanup. If no option is supplied, the launcher continues to use the system temporary directory. These pathname and mode checks do not establish ACL, mount, process, desktop, audio or identity isolation; the command still denies microphone access.

The release builder packages the protected browser launcher, watchdog, loopback server, HTML, CSS, AudioWorklet and an esbuild browser bundle. Runtime JavaScript dependencies used by the browser are included in the bundle. The release itself needs an administrator-trusted Node executable and Chromium and their transitive system dependencies. It includes a status-only socket service unit; it does not include a physical launcher, a hardware broker, a shared desktop, or a hardware permission rule. Its installed entry point always uses the prebuilt browser bundle and leaves the microphone policy disabled.

Create a new staging directory as the ordinary developer, without root:

```sh
node scripts/build-instrumentation-release.mjs /tmp/nodevision-release-review
node scripts/verify-instrumentation-release.mjs /tmp/nodevision-release-review
```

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
  ApplicationSystem/Instrumentation/ProtectedBrowserWatchdog.mjs \
  ApplicationSystem/Instrumentation/ProtectedInstrumentationServer.mjs \
  ApplicationSystem/Instrumentation/deployment/InstalledLauncher.mjs \
  ApplicationSystem/Instrumentation/deployment/CanaryHost.mjs \
  ApplicationSystem/Instrumentation/deployment/ProtectedIpcSession.mjs \
  ApplicationSystem/Instrumentation/deployment/ProtectedIpcSocket.py \
  ApplicationSystem/Instrumentation/deployment/ProbeStatus.py \
  ApplicationSystem/Instrumentation/deployment/ProtectedIpcConnection.mjs \
  ApplicationSystem/Instrumentation/deployment/systemd/nodevision-instrumentation-status.service \
  ApplicationSystem/Instrumentation/storage/ProtectedRecordingApi.mjs \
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
node scripts/probe-instrumentation-canary.mjs /run/user/PROTECTED_UID/nodevision-canary-XXXXXX CANARY_PID
```

Use the actual printed directory and PID in place of the placeholders. The probe opens only the named canary files and `/proc/PID/mem`; it does not read their contents or process memory. It also attempts to connect to the disposable socket. A result of `true` means access was possible; `false` means the operation was denied; an error or timeout is **inconclusive**, not a pass. Confirm that the protected host remains alive and can itself access its canaries. Stop it and verify its directory is removed. The harness was tested only as one ordinary identity, where it correctly detected accessible files and socket. Real distinct-identity verification remains unexecuted.

Repeat the ordinary probe from the documented unconfined preview, managed PHP, a previously detached authored preview descendant, a separately started ordinary process, and another application instance where practical. A detached child must be started **before** the protected canary and be given only its disposable path and PID afterward; no real recording or credential should be read. The older same-user preview test demonstrates the importance of this scenario but is not evidence that a separate identity passed. Check executable modification and actual GUI/audio/IPC isolation independently: this harness does not establish them.

To inspect a staged or installed release without granting it trust, run `node scripts/check-protected-instrumentation-deployment.mjs --release RELEASE_DIRECTORY` from a trusted diagnostic copy. It reports whether root ownership and mode observations failed or remain unverified and whether files match the manifest. It always keeps physical activation disabled; ACLs, mount topology, interpreter dependencies, trusted provenance and desktop/audio policy require independent review.

## First physical microphone acceptance, pending

After a future physical-capable launcher exists and its actual deployment validator reports every required condition satisfied, launch it using the command supplied by that validated deployment. There is no such command in this checkpoint. In the isolated protected window, explicitly enroll discovery, select the specific microphone endpoint, choose the intended mono or stereo channel count and rate, inspect the application review, and approve once. Separately respond to Chromium's microphone permission. Record a short spoken test, stop, and confirm the device indicator turns off; Apply the pending recording only after reviewing its status. Prepare and perform audible playback in the protected session, explicitly export a WAV to an intentionally chosen location, and reopen that copy. Start another reviewed acquisition and revoke it, confirming that the browser and operating-system microphone indicators stop. Close the protected window and verify the protected browser, service and audio stream have terminated. If identity, endpoint, channel negotiation, isolation, or cleanup is uncertain, stop and do not accept physical capture. Fake-media and muted-playback tests do not satisfy this procedure.

The earlier `ProtectedIpcContract.mjs` is a bounded status-only message schema intended for a future broker. It accepts no commands, paths, recordings or device operations and cannot authorize a peer; it is not a running socket service. A real broker must first authenticate peer credentials and enforce OS-level socket access, request lifetimes, process separation and explicit declassification. The disposable canary socket is only a permission test and is not that broker.

The staged release was tested by serving its prebuilt assets on a disposable loopback origin and launching a headless Chromium process, then confirming its temporary profile was removed. That test uses a disposable test browser and is not evidence of a separate desktop or physical isolation.

### INST-0.7 canary additions

The canary host also creates disposable recording and sample-buffer markers. The ordinary probe attempts to open those for reading, opens the disposable config for writing without modifying it, and opens the protected process's `/proc/PID/environ` and `/proc/PID/fd` directory without reading them. As before, only an explicit permission denial is evidence of denial; missing processes, inaccessible proc mounts, timeouts and other errors are inconclusive. Verify host liveness and host-side access separately. These probes do not test installed-code modification, executable substitution, peer impersonation, replay, GUI/audio isolation, stale credentials or interference with startup/shutdown. A same-identity test detected access; no separate-identity test was run. Test those remaining cases with independently designed harmless fixtures before any physical gate is considered.

### INST-0.8 status-only service package

The release now includes the `ProtectedIpcSocket.py`, `ProtectedIpcConnection.mjs`, `ProtectedIpcSession.mjs`, `ProbeStatus.py` and `nodevision-instrumentation-status.service` files. The unit creates private runtime and state directories for the dedicated unprivileged identity, inherits a minimal environment, denies device access and internet address families, and runs only the status socket. The browser launcher still uses a temporary profile and is not connected to this service; the recording store is also not connected or packaged. This package does **not** supply a protected desktop, audio session, recording service or physical-capable launch. Python 3, Node, Chromium and all system dependencies must be independently trusted. The release manifest is only a consistency check, not a signature or evidence of trusted provenance.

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

The probe should print `status=ok`; it is a same-identity test only. From the ordinary account, attempt to connect to the status socket and require an actual permission denial, then run the existing disposable cross-identity probes and check protected process and installed-code isolation. Failure or an inconclusive result blocks acceptance. `SO_PEERCRED` authenticates the UID at connection time, not an individual application or document; same-UID processes can impersonate one another. The socket and directory are private to the instrumentation UID and the only granted operation is status. There is no ordinary-workspace access to status in this unit.

To roll back, stop the unit, atomically replace the administrator-owned `current` link with a link to the prior independently reviewed version, then start the unit and rerun the same status probe and canaries. To uninstall this status service, review and run `systemctl disable --now nodevision-instrumentation-status.service`, remove only `/etc/systemd/system/nodevision-instrumentation-status.service`, and run `systemctl daemon-reload`. The administrator must separately decide whether to retain `/var/lib/nodevision-instrumentation`, reviewed releases and the account; these instructions do not delete them. Do not remove user recordings or change device permissions as part of status-service removal.

# INST-021-P2 disposable Fedora guest procedure

## Current continuation — 2026-12-13

The private Chromium bootstrap fix passes local real-browser and origin-denial tests. The guest runner now has an ordered `run-all` action, real signed-review and socket-integrity checkpoints, and additional browser cases. Its socket probes also test runtime-directory permissions and wrong ownership with restoration. The dedicated Polkit action and probes have not been exercised on Fedora. Full adversarial identity, session transitions and other required negative cases remain incomplete; the complete guest campaign is **not ready to execute without further implementation**. In particular, lock during the specific acquisition-approval dialog remains unimplemented. The candidate RPM is unsigned and must be independently reviewed before the guest-only installation.

The browser driver requires the runtime and its Notebook to be private, owned non-symlink directories. After login it checks a temporary sentinel from that Notebook against the workspace URL before creating test documents; a mismatch fails the case. It removes its own sentinel afterwards. Run individual stages from the same ordinary graphical session, with human protected review and desktop switching as instructed by each stage. Privileged stages use Polkit and a root-owned dispatcher with a fixed action list; they require a separate guest administrator to authenticate; the ordinary account is not granted sudo or administrator membership. Reports do not certify the results cryptographically.

## Current working-tree status

P2 remains incomplete. The clocked ALSA ioplug has passed repeated local tests through the real PortAudio adapter and worker, with fixture authentication and review. A serial-qualified USB binding and device-specific access artifacts are implemented but have not been exercised on physical hardware. The installed Fedora, real-UID and Chromium campaigns have not been run; several required campaign groups remain unimplemented. This guide describes only a disposable QEMU/KVM guest with no sound devices, not a physical installation.

The synthetic worker probe uses a timer-driven ALSA endpoint, not the unclocked file/null diagnostic. On a host without `/dev/snd` or `/dev/dsp`, with ALSA development headers, PortAudio and Python sounddevice available, run:

```sh
PYTHONDONTWRITEBYTECODE=1 /usr/bin/python3 -I scripts/inst021-p2/synthetic-portaudio-probe.py
```

`--source unclocked` is the historical failure reproducer. The clocked source checks all 240,000 stereo frames and real capture time; the more complete `clocked-adapter-integration.mjs` exercises the JS adapter, worker, early Stop, cancellation and mono with test gate/review fixtures. Neither is installed guest qualification. A separate independent verifier is `scripts/inst021-p2/inspect-stereo.py ABSOLUTE_WAV`.

The guest stage runner maintains private state and reports passed, failed, skipped and unexecuted stages; it never claims P2 complete while required work is missing. Start it as the ordinary guest user, after reviewing the procedures below:

```sh
cd /home/nv-workspace/source
/usr/bin/python3 -I scripts/inst021-p2/campaign.py /tmp/nv-p2-campaign-$(id -u) init
/usr/bin/python3 -I scripts/inst021-p2/campaign.py /tmp/nv-p2-campaign-$(id -u) report
```

Run an implemented stage with `... campaign.py /tmp/nv-p2-campaign-$(id -u) run STAGE`. The report lists all stage names. Re-running or skipping a foundational stage invalidates subsequent results; re-running the browser success case invalidates saved PCM and evidence, and other changed cases invalidate evidence. `environment-preflight`, `source-validation`, `package-build`, `guest-install` and `clocked-install` precede the signed session review and identity/browser stages; installation stages require explicit terminal confirmation. Set `NV_P2_RUNTIME_ROOT` and `NV_P2_WORKSPACE_URL` for browser stages. `evidence-collection` saves a bounded local snapshot in a new `evidence-*` directory; `report` writes `report.json` and `summary.txt` in the campaign directory. These local results are not signed attestations. Use `... campaign.py /tmp/nv-p2-campaign-$(id -u) run-all` to resume in order; it stops at the first failed, skipped or unimplemented stage and writes reports. It is not yet a complete qualification because required stages remain unimplemented. `skip STAGE --reason "reason"` records an explicit skip and cannot make the qualification pass.

## Resumable stage commands

After guest provisioning and source transfer, run as `nv-workspace`; these are partial qualification stages, not a complete P2 acceptance command. The `init` directory must not already exist. `run-all` prompts for guest installation and protected-session checkpoints, and currently stops when it reaches an unimplemented required stage.

```sh
cd /home/nv-workspace/source
export P2_CAMPAIGN="/tmp/nv-p2-campaign-$(id -u)"
export NV_P2_RUNTIME_ROOT="/tmp/nv-p2-workspace-$(id -u)"
export NV_P2_WORKSPACE_URL=http://127.0.0.1:3000/
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" init
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" run-all
```

After it stops, independently run eligible stages once their prerequisites are met. `server-impersonation` requires stopping the ordinary workspace; restart that workspace afterwards. `handoff-sequence-replay` uses the real handoff socket with the protected launcher stopped and tests protocol sequence replay, not the entire proposal replay matrix. `socket-integrity` and `socket-wrong-owner` require the protected launcher to be stopped. Browser stages require it to be running and the protected session review current, except the incorrect-audio-configuration and missing-synthetic-microphone stages, which require the launcher stopped. Do not treat these stages as substitutes for `identity-full` or the remaining negative cases.

```sh
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" run third-http-denial
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" run server-impersonation
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" run handoff-sequence-replay
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" run socket-integrity
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" run socket-wrong-owner
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" run directory-wrong-owner
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" run socket-integrity
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" run synthetic-adapter
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" run browser-incorrect-audio-configuration
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" run browser-missing-synthetic-microphone
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" run browser-success
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" run independent-saved-pcm
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" run evidence-collection
/usr/bin/python3 -I scripts/inst021-p2/campaign.py "$P2_CAMPAIGN" report
```

The directory ownership stage moves the protected runtime directory aside temporarily and substitutes an empty third-UID directory, then checks restoration of the original inode. If interrupted or restoration fails, stop and inspect the guest runtime directory and its `nodevision-instrumentation.nv-p2-held-*` backup before continuing; do not overwrite either blindly. The following socket-integrity run checks connection and restart after restoration. For the implemented lock/switch acquisition and release cases, wait for the terminal's protected-phase checkpoint before locking or switching; an earlier transition does not count. The runner writes `$P2_CAMPAIGN/report.json` and `$P2_CAMPAIGN/summary.txt`; the evidence stage returns its own `$P2_CAMPAIGN/evidence-*/report.json` and `summary.txt`. The report intentionally exits nonzero while requirements are unexecuted, skipped or failed. To run a particular negative case use `run browser-CASE`, with the exact stage name from the report. A positive local report is not independent attestation and does not establish physical acceptance.

## Host and guest

Use an x86-64 machine with at least 8 GiB RAM, roughly 40 GiB free storage and hardware virtualization enabled. A guest needs 4 vCPUs, 4 GiB RAM and a 32 GiB dynamically allocated disk. `/dev/kvm` access gives practical speed; QEMU's software fallback can be extremely slow. The VM script creates no virtual sound card, USB passthrough, shared host filesystem or host service. It forwards guest SSH only to host loopback port 22222. The [Fedora Workstation download](https://fedoraproject.org/workstation/download/) provides the GNOME installation image and checksum verification instructions.

On Henry's Fedora host, only if the tools are absent, this administrator command installs QEMU and its GTK display support; it does not create guest users or change host audio permissions:

```sh
sudo dnf install qemu-system-x86 qemu-img qemu-ui-gtk
```

From the current checkout, choose a new private VM directory and the verified ISO. `snapshot.py` packages tracked source and selected untracked instrumentation changes without a commit, and excludes Notebook, common private directories and key extensions. It does not inspect file contents for secrets: review `tar -tzf` before copying.

```sh
cd ~/Nodevision
vm_dir="$HOME/inst021-p2-guest"
iso="$HOME/Downloads/REPLACE_WITH_VERIFIED_FEDORA_WORKSTATION_ISO.iso"
sh scripts/inst021-p2/vm.sh create "$vm_dir"
python3 scripts/inst021-p2/snapshot.py "$vm_dir/source.tar.gz"
tar -tzf "$vm_dir/source.tar.gz" | less
sh scripts/inst021-p2/vm.sh run "$vm_dir" "$iso"
```

Install Fedora Workstation to the **guest disk**, create a guest administrator named `guestadmin`, and use the GNOME Wayland session. The script remains attached to the guest console. In the guest administrator terminal, start SSH temporarily; this affects the guest only:

```sh
sudo systemctl start sshd
```

From another host terminal, use the loopback-forwarded SSH connection and confirm the displayed guest fingerprint before transferring the archive:

```sh
scp -P 22222 "$vm_dir/source.tar.gz" guestadmin@127.0.0.1:/tmp/inst021-source.tar.gz
```

If guest SSH is blocked, inspect the guest firewall before allowing SSH in that guest; do not change the host firewall. Inside the guest, unpack only into the disposable guest administrator's directory. Inspect the provisioning scripts before executing them as guest root. The apply command installs the listed Fedora dependencies, copies the reviewed guest helpers to root-owned `/usr/local/libexec/nodevision-p2`, installs the dedicated `org.nodevision.p2.dispatch` Polkit action, and creates `nv-workspace`, `nv-protected`, and `nv-third`; it refuses existing names and changes no device rule or SELinux setting. Review the helper source before applying. The runner checks that the root-owned copies and policy match the workspace source and rejects a noninteractive authorization or denial. The policy defaults to administrator authentication without a retained authorization. A guest administrator must inspect local Polkit rules for overrides: the noninteractive check alone cannot establish that a rule has not changed the required authentication identity. Actual Fedora Polkit behavior remains unverified. If the source snapshot changes, review the updated helpers and policy in the guest administrator checkout and refresh them as guest administrator before rerunning the affected stage:

```sh
cd ~/inst021-source/scripts/inst021-p2
for helper in admin-dispatch.py install-local-dev.sh identity-campaign.py untrusted-peer.py untrusted-http.py impersonating-handoff.py verify-impersonation-report.py verify-session-report.py verify-socket-integrity-report.py verify-handoff-replay-report.py verify-wrong-owner-report.py verify-audio-fault-report.py wrong-owner-socket.py qualification-audio-fault.py wrong-owner-directory.py verify-directory-owner-report.py; do
  mode=0644; [ "$helper" != admin-dispatch.py ] || mode=0755
  sudo install -o root -g root -m "$mode" "$helper" "/usr/local/libexec/nodevision-p2/$helper"
done
sudo install -o root -g root -m 0644 org.nodevision.p2.policy /usr/share/polkit-1/actions/org.nodevision.p2.policy
```

Set passwords only for the two graphical users.

```sh
mkdir -p ~/inst021-source
cd ~/inst021-source
tar -xzf /tmp/inst021-source.tar.gz
sh scripts/inst021-p2/guest-setup.sh --plan
sudo sh scripts/inst021-p2/guest-setup.sh --apply --disposable-qemu-guest
sudo passwd nv-workspace
sudo passwd nv-protected
sudo install -d -o nv-workspace -g nv-workspace -m 0700 /home/nv-workspace/source
sudo -u nv-workspace tar -xzf /tmp/inst021-source.tar.gz -C /home/nv-workspace/source
```

Log into the guest's `nv-workspace` GNOME session. The two npm commands use the preserved lockfiles and install development dependencies **inside the guest**; their network and native build requirements have not been qualified on Fedora:

```sh
cd ~/source
npm ci --no-audit --no-fund
(cd ApplicationSystem && npm ci --no-audit --no-fund)
node scripts/build-instrumentation-native-rpm.mjs /tmp/nv-p2-native-rpm
```

The build outputs an unsigned RPM plus `rpm-file-manifest.txt`; its builder checks the extracted manifest, file modes/owners, path allowlist and absence of RPM scriptlets. Review both before installation. From the guest administrator session only, this command installs that candidate, creates two guest-local signing keys and a root-controlled policy, and creates private protected storage. It snapshots the reviewed SHA-256 into a root-owned temporary directory before inspection and installation. It uses `--nogpgcheck` for this one locally built, unsigned RPM; it does not assert public-release authenticity. It signs the installed manifest with the locally generated release key, but **does not sign a deployment review**, enable a unit or grant a device permission.

```sh
sudo sh /usr/local/libexec/nodevision-p2/install-local-dev.sh --plan
candidate=/tmp/nv-p2-native-rpm/nodevision-instrumentation-physical-native-candidate-0.15.0-1.noarch.rpm
sha256sum "$candidate"
# Compare this digest with the independently reviewed candidate before continuing.
reviewed_sha=PASTE_THE_REVIEWED_64_CHARACTER_SHA256
sudo sh /usr/local/libexec/nodevision-p2/install-local-dev.sh --apply --disposable-qemu-guest "$candidate" "$reviewed_sha"
```

Install the guest-only clocked endpoint as described below **before** creating the review request, so its hashes are included. The release, policy and session review still require independent inspection. The keys are guest-only in `/root/nodevision-p2-dev-keys`; they are not included in the RPM or the source archive. To inspect the candidate from `nv-protected`, log into its own local GNOME/Wayland session and run:

```sh
release=/opt/nodevision-instrumentation/physical/releases/0.15.0
/usr/bin/node "$release/ApplicationSystem/Instrumentation/deployment/NativeDevelopmentPreflight.mjs" "$release"
mkdir -m 0700 "$XDG_RUNTIME_DIR/nodevision-instrumentation"
/usr/bin/node "$release/ApplicationSystem/Instrumentation/deployment/PhysicalReviewRequest.mjs" > "$XDG_RUNTIME_DIR/nodevision-instrumentation/review-request.json"
```

The preflight reports observations, not acceptance. `PhysicalReviewRequest` requires all existing gate prerequisites and may fail on this unqualified guest; do not bypass it. It writes an unsigned request containing **null** evidence and timestamps. The administrator must independently perform the twelve named reviews, preserve and hash their actual evidence, complete the request with those hashes and valid times, and sign the exact reviewed JSON with the separate guest review key as described in [the physical candidate guide](inst-015-physical-deployment.md). The protected runtime must receive `deployment-review.json` and `deployment-review.sig` with mode 0600, readable only by the protected account. **Do not invent evidence or sign the null template.** Until an actual review exists, the production gate and probes correctly fail closed. Preparing and validating that review workflow is still implementation/qualification work.

## Real-identity socket subset

After the signed session review and ordinary workspace exist, stop the candidate launcher so its native socket is free. In the ordinary guest session, start Nodevision from the source with a fresh disposable runtime; this uses the ordinary server initialization and production handoff routes:

```sh
cd /home/nv-workspace/source
runtime="/tmp/nv-p2-workspace-$(id -u)"
mkdir -m 0700 "$runtime"
mkdir -m 0700 "$runtime/Notebook"
ln -s "$PWD/ApplicationSystem" "$runtime/ApplicationSystem"
NODEVISION_ROOT="$runtime" NODEVISION_PHP_ENABLED=0 PORT=3000 node start-servers.js
```

Switch to the protected session and, from its own terminal (not a systemd user service without a logind session), start the installed production-gate probe. It does not discover devices. It checks the actual native client/host and protected-to-workspace socket, then keeps both sockets open for 90 seconds. There must be no live request.

```sh
release=/opt/nodevision-instrumentation/physical/releases/0.15.0
umask 077
/usr/bin/node "$release/ApplicationSystem/Instrumentation/deployment/PhysicalUidQualification.mjs" > "$XDG_RUNTIME_DIR/nv-p2-protected.json"
```

Quickly switch to the guest administrator session and run the root-owned-process orchestrator from the workspace checkout. It checks the protected-owned probe report and private runtime/socket modes, then uses `runuser` to run real denial probes as the ordinary and third identities. It emits one JSON object and a human-readable summary. After the denial probes it signals the protected process to ping the same production handoff again, checking that authentication failures did not disrupt the authorized connection. A missing/expired probe, missing policy or unavailable peer fails or is inconclusive; there is no test-gate fallback.

```sh
sudo /usr/bin/python3 -I /usr/local/libexec/nodevision-p2/identity-campaign.py | tee /tmp/inst021-identity-result.json
```

The denial probes attempt to unlink the actual native socket; if an isolation defect permits that operation, the case fails and the protected probe must be restarted. A successful JSON result has `"passed": true` **and** `"p2Complete": false`. It covers only the listed socket subset. It does not exercise acquisition, graphical session switching, third-identity server impersonation, SELinux policy, or the installed Chromium campaign. The protected probe exits on Enter or after 90 seconds. Its output is trusted only to the extent that the protected guest account and root-controlled installed release are trusted; this is not a cryptographically independent certification.

## Clocked audio and browser campaign

After installing the candidate and before generating and signing the session review, install the guest-only clocked source from the signed release:

```sh
sudo sh /opt/nodevision-instrumentation/physical/releases/0.15.0/scripts/inst021-p2/install-clocked-audio.sh --plan
sudo sh /opt/nodevision-instrumentation/physical/releases/0.15.0/scripts/inst021-p2/install-clocked-audio.sh --apply --disposable-qemu-guest
```

The installer requires the root-controlled disposable guest marker, QEMU/KVM and absence of audio device nodes. It compiles the signed source and installs a root-controlled ALSA configuration and hash-pinned plugin. The session review binds the configuration; changing it requires a fresh review. USB and synthetic configurations cannot coexist. The installer and this guest procedure have not yet been executed on Fedora.

After a real evidence-backed review, start `PhysicalLauncher.mjs` from the protected graphical terminal, then in the ordinary session run:

```sh
cd /home/nv-workspace/source
export NV_P2_RUNTIME_ROOT="/tmp/nv-p2-workspace-$(id -u)"
export NV_P2_WORKSPACE_URL=http://127.0.0.1:3000/
/usr/bin/python3 -I scripts/inst021-p2/campaign.py /tmp/nv-p2-campaign-$(id -u) run browser-success
```

Log in to Chromium, confirm the ordinary proposal and explicitly operate every protected review. The success case verifies 240,000 stereo frames with the independent deterministic PCM inspector, preview, Apply, undo, redo, save, reopen, duplicate delivery and replay. No result exists until the real guest run passes. The runner also lists independently runnable denial, cancellation, lock, switching, interruption, reconnection and corrupted/partial result cases. Corruption cases intentionally alter a result chunk in the ordinary browser after real acquisition; they test rejection, not the successful integration. The stale-disk-revision case deliberately makes a competing edit and requires declining the save-conflict prompts; document-switch and concurrent-proposal cases are also present but unexecuted. The workspace-interruption case requires stopping the ordinary workspace from another guest terminal while the protected desktop stays active; it verifies the disposable WAV before and after, but remains unexecuted. The cancellation-during-transfer case holds one ordinary HTTP result response while activating the real editor cancel control. The incorrect-audio-configuration stage temporarily alters the marked guest ALSA configuration. The missing-synthetic-microphone stage temporarily holds the guest plugin aside. Each requires the installed protected gate to reject the fault, verifies the ordinary WAV is unchanged, and restores the guest file; local restoration tests pass but neither guest stage has run. These cover the synthetic endpoint and do not verify a physical unplug. If restoration is reported failed, stop qualification and inspect the guest configuration or the `.nv-p2-held-*` plugin in `/opt/nodevision-instrumentation/p2-audio`; do not overwrite a replacement automatically.

For the separate physical USB candidate, `prepare-usb-audio.mjs` generates reviewable policy, ALSA and narrowly serial-qualified udev artifacts. `install-usb-audio.sh --plan` describes the administrator action; do not apply it in the hardware-free guest. Fedora ACL, SELinux, desktop contention, lifecycle and physical device behavior require independent acceptance; no physical capture has been attempted.

## Results and removal

Copy `/tmp/inst021-identity-result.json` back to the host with `scp -P 22222 guestadmin@127.0.0.1:/tmp/inst021-identity-result.json .` only after verifying the guest administrator can read the file. Preserve relevant logs without audio samples or private keys. Inside the disposable guest, removal of just the candidate RPM is `sudo dnf remove nodevision-instrumentation-physical-native-candidate`; that command does not remove the guest policy, private keys, users or protected storage. Destroying the whole guest removes all guest-only state. Shut it down first. On the host, after checking `$vm_dir` is the intended directory, remove its `fedora.qcow2` and `source.tar.gz` and then the empty directory. This does not touch Henry's real Notebook or installation.

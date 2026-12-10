# INST-0.15 protected microphone candidate

This is an **unsigned, unaccepted physical-microphone deployment candidate** for administrator review. It is separate from the simulation launcher. It has not been installed, independently security-reviewed, exercised with Chromium on Fedora, or used with a physical microphone. Do not sign a deployment review or attempt physical capture until every acceptance item below has passed. No supplied switch bypasses the candidate's gate.

The intended deployment is a dedicated unprivileged interactive local GNOME/Wayland session on Henry's Fedora laptop. Its own compositor, D-Bus, PipeWire/WirePlumber and portal handle the existing protected browser recorder; this design does not grant the ordinary workspace raw microphone access. Henry explicitly enrolls the selected endpoint, approves each acquisition and explicitly exports any recording. The separate USBTMC physical service and scope UI remain unimplemented.

## What the candidate enforces

`PhysicalLauncher.mjs` accepts no arguments. Before allowing browser microphone requests it requires a root-controlled installation, configuration and distinct keys; independently pinned Ed25519 signatures on the exact physical-candidate manifest and administrator review; distinct non-root ordinary and protected UIDs; host user, PID and mount namespaces; Fedora with SELinux enforcing; the launcher's actual active local `seat0` Wayland logind session; private runtime, Wayland, PipeWire and D-Bus sockets; private separate browser-profile and recording directories; and a signed review bound to this boot, session, UIDs, manifest, actual Node, Chromium and Python executable hashes and a digest of the observed runtime, sockets and storage identities. The review expires within eight hours. It must contain individually named hashes for the administrator's release, dependency, identity, process/IPC, display, audio, portal, SELinux, storage, device-policy, launcher and cleanup evidence.

The launcher passes a minimal environment to its owned browser, keeps its one-use launch credential in a mode-0600 file inside the private disposable profile instead of its process arguments, and periodically checks the signed review, policy, key and signature files, session, socket identities and storage directories. It stops the browser when the review expires, a check fails or monitoring stalls. Browser and DMS enrollment/recording reviews remain separate and require user action. Opening a WAV or toolbar does not request microphone access.

The administrator's signature authenticates that person's review and evidence hashes; it does **not** prove the content or completeness of the underlying tests. Presence of private sockets, SELinux enforcing, file ownership and a matching hash do not by themselves prove display, audio, process or portal isolation. The administrator must independently verify those properties, the actual installed release and dependencies, ACLs, mounts, user namespace and device policy before signing. The gate is path-based and does not provide an atomic filesystem snapshot. The protected account and root are trusted; this design does not defend against malicious code already running as the protected identity or against a privileged administrator.

The file bootstrap is tested with a disposable browser stand-in only. Real Chromium may reject file-to-loopback navigation under the unchanged fetch-metadata policy. Run the supported-host launcher test below before any physical review is signed; a failure is a blocker, and origin checks must not be weakened as a workaround. Browser capture continuity and actual Fedora portal/audio behavior also require target testing.

## Installation and acceptance checklist

| Component / responsible person | Implementation and review | Installation and laptop verification | Expected result and recovery |
| --- | --- | --- | --- |
| Release / independent release authority and administrator | Launcher, gate, verifier and unsigned package exist; source, builder, dependency chain, signing key and exact payload need independent review. | Administrator installs an authenticated release and its independently pinned key and signature on Fedora. | Installed manifest and contents match the reviewed release; on a mismatch stop and select a previously verified version. |
| Interactive identity and storage / administrator | Policy and directory checks exist; the interactive account, effective ACLs, mount protection and retention policy require administrator review. | Administrator provisions a distinct non-root login and separate private profile and recording directories on the laptop. | Ordinary identity cannot access protected credentials or recordings. Stop the session and revert only the approved account/policy changes; preserve recordings. |
| Desktop, audio, portal, SELinux / administrator | Runtime checks exist; isolated compositor, audio, portal and device policy are **not independently established** by these checks or a signature. | Verify GNOME/Wayland, local logind, SELinux enforcement and cross-identity negative tests on Fedora. | Each separation test succeeds; stop on failure or uncertainty and revert the reviewed target changes. Do not share session credentials as a workaround. |
| Browser/bootstrap and lifecycle / administrator and Henry | Private bootstrap, one-use credential and cleanup have stand-in tests; actual Chromium navigation and complete gate monitoring are untested. | Run supported-host browser and isolated-session tests on the laptop; inspect cleanup and revocation. | Browser reaches only the protected origin and closes on failure/expiry. If it does not, stop; correct and rereview the implementation before physical use. |
| Microphone and protected recording / Henry | Enrollment, per-operation review, PCM, Apply/Discard and revision store are implemented and fake-tested; actual capture and continuity are unverified. | After the prior rows pass and a session review is signed, Henry explicitly enrolls and approves the intended endpoint. | Five-second recording, save/reopen, export and revocation pass. Cancel and stop on unexpected samples or unconfirmed cleanup; keep recordings. |
| USBTMC / administrator and Henry | Read-only Tek reader and acquisition bridge have fake tests; physical authenticated endpoint service and UI binding are missing, and the model is unconfirmed. | Requires additional implementation, reviewed device-specific installation and supervised testing on the actual instrument. | Only the confirmed endpoint and bounded read-only queries work, with calibration and cleanup verified. Stop and revoke on uncertainty. |

## Build and authenticate

From a reviewed source checkout with its build dependencies installed:

```sh
node scripts/build-instrumentation-physical-release.mjs /tmp/nodevision-physical-review
node --input-type=module -e 'import {verifyInstrumentationRelease as v} from "./ApplicationSystem/Instrumentation/deployment/ReleaseVerifier.mjs"; console.log(await v(process.argv[1], {purpose:"physical-candidate"}))' /tmp/nodevision-physical-review
node scripts/build-instrumentation-physical-rpm.mjs /tmp/nodevision-physical-rpm
rpm -qpl /tmp/nodevision-physical-rpm/*.rpm
rpm -qp --scripts /tmp/nodevision-physical-rpm/*.rpm
```

These commands create new unprivileged staging directories. The RPM is a separately built unsigned candidate containing only the versioned release; it has no scriptlets and does not create users, install or enable services, modify policy, or grant device access. The RPM and staging directory have separately generated manifests: sign and verify the exact manifest belonging to the payload actually selected for installation. Manifest hashes establish consistency only. An independent release authority must review the source, builder and exact selected contents, sign the **exact bytes** of `manifest.json` with an Ed25519 private key held outside the workspace, and convey the public key fingerprint through an independent trusted channel. The launcher uses `/etc/nodevision-instrumentation/release-key.pem` and the separate 64-byte raw `/etc/nodevision-instrumentation/release.sig`, both root-controlled. The independent verifier and its dependencies must already be trusted; do not bootstrap trust by running a verifier from the unverified candidate.

For the reviewed release actually selected, a release authority can sign the manifest and derive the public-key pin as follows; substitute the authority's independently controlled paths and never place the private key in the release:

```sh
openssl pkeyutl -sign -rawin -inkey /secure/release-private-key.pem -in /path/to/selected-release/manifest.json -out /secure/release.sig
openssl pkey -pubin -in /secure/release-public-key.pem -outform DER | sha256sum
openssl pkeyutl -verify -rawin -pubin -inkey /secure/release-public-key.pem -sigfile /secure/release.sig -in /path/to/selected-release/manifest.json
```

The independently trusted verifier must also check every file against that manifest and its physical-candidate layout. If using an RPM, independently authenticate the RPM itself, inspect `rpm -qpl`, `rpm -qp --scripts` and dependencies, and compare its extracted payload with the signed manifest before an administrator chooses to install. Do not treat this unsigned development RPM as trusted.

The administrator may then install the exact independently authenticated release into a new root-controlled version directory. The optional user-service template is a review artifact; it creates no account and is not enabled automatically. A user service may not inherit a logind session on every desktop; the gate rejects such a launch. Review the target desktop's actual session behavior. Keep the existing simulation package separate and retain a prior reviewed version for rollback.

## Configure and review the target session

The administrator provisions a distinct interactive account and private profile and recording directories, verifies their effective ACLs and ownership, and prepares root-owned `/etc/nodevision-instrumentation/microphone-policy.json` using the included **invalid placeholder** template. Fill the protected and ordinary UIDs, distinct absolute private directories, and independently authenticated release/review public-key fingerprints. The gate refuses malformed policies, root or identical UIDs, overlapping storage, unsigned releases, or a missing policy. The review authority's public key belongs at root-controlled `/etc/nodevision-instrumentation/review-key.pem`; its private key is never supplied to the launcher.

Log in locally to the dedicated protected session. Create its private `/run/user/PROTECTED_UID/nodevision-instrumentation` directory with mode 0700. From the root-controlled candidate, run as that protected user:

```sh
/usr/bin/node /opt/nodevision-instrumentation/physical/releases/0.15.0/ApplicationSystem/Instrumentation/deployment/PhysicalReviewRequest.mjs
```

The command performs the fixed live prerequisites and prints an **unsigned, invalid template** containing the observed boot, logind session, UIDs, manifest and executable hashes. It does not enumerate or open a microphone. If it fails, resolve the actual prerequisite and rerun; do not replace observations or add an override. The administrator independently performs and records all twelve named reviews, hashes each actual evidence artifact, fills those hashes and the issuance/expiry times in milliseconds since the Unix epoch, and signs the exact resulting UTF-8 JSON with the independent review key. Expiry must be after issuance, still in the future and no more than eight hours after issuance. A new boot or logind session requires a new review.

For example, an administrator with the separate Ed25519 review private key can create a raw signature using a trusted OpenSSL installation:

```sh
openssl pkeyutl -sign -rawin -inkey /secure/review-private-key.pem -in deployment-review.json -out deployment-review.sig
```

Place the exact signed JSON and raw signature in the protected runtime directory as `deployment-review.json` and `deployment-review.sig`, owned by the protected UID with mode 0600. Retain the referenced evidence under administrator control for audit. Root policy or signature removal, a changed review, expired approval, session loss, changed socket identity or changed private directory causes the launcher to stop on its next check. Stop the session explicitly before upgrading the release or system dependencies; the monitor does not continuously rehash every executable.

## Supported-host checks and supervised acceptance

Before signing a physical deployment review, from a reviewed source checkout on the target or another suitable Fedora test host run the fake-media and launcher checks in [browser acceptance](inst-014-browser-acceptance.md), including:

```sh
node --test --test-name-pattern='private bootstrap reaches' ApplicationSystem/Instrumentation/ProtectedBrowserLauncher.test.mjs
```

Also perform the separate-identity canary and negative process, IPC, compositor, portal, audio, executable, ACL/mount and SELinux checks described in [release installation](instrumentation-release-installation.md). Verify that the ordinary identity cannot read the private bootstrap or use the protected session; a timeout, inaccessible observation or missing test is inconclusive. Run device-independent tests with fake streams and fake USBTMC. None of these actions is physical acceptance.

Only after independent review, administrator installation, all target checks and the session-bound signature, Henry may run this fixed command in the accepted dedicated session:

```sh
/usr/bin/node /opt/nodevision-instrumentation/physical/releases/0.15.0/ApplicationSystem/Instrumentation/deployment/PhysicalLauncher.mjs
```

The actual five-second microphone procedure, save/reopen, independent WAV inspection and revocation are in [deployment preparation](inst-014-deployment-candidate.md#first-supervised-microphone-acceptance). Stop on a failed, inconclusive or unexpected result. Do not access an oscilloscope until its model and transport are confirmed and a separate authenticated read-only endpoint path is implemented and accepted.

For rollback, stop the candidate and confirm browser, tracks, audio graph and profile cleanup; remove or revoke the signed review and policy under administrator control; then select a prior independently authenticated version. Preserve protected recordings unless a separate retention decision authorizes their removal. Account, policy, unit and state removal require explicit administrator review.

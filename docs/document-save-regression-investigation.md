# Document save regression investigation

## Outstanding checklist

- [x] Trace shared save, authorization, revision and isolated worker paths.
- [x] Correct the worker's file-specific Landlock access when `/etc/ssl/openssl.cnf` is a symlink to a file outside `/etc/ssl`.
- [ ] Verify the corrected worker and document saving on the affected machine after the change is installed.
- [x] Protect MIDI dirty state on save failure and concurrent edits; surface toolbar and switch errors.
- [x] Cover system OpenSSL configuration under the real Linux worker and retain isolation checks.
- [x] Repair cross-origin iframe cleanup.
- [x] Investigate mode-layout discovery and repeated toolbar messages.
- [x] Capture missing-resource and toolbar-update counts in the disposable MIDI workflow; the original report's other URLs remain unavailable for comparison.
- [x] Exercise toolbar save, switch guard, shortcut, native MIDI copy, failure, conflict, authorization, CSV editor saving, and PNG/JPEG editing and reopening in production Chromium.
- [x] Exercise representative editor families and inspect MIDI Save As availability; the File menu exposes Save File and Save As Template, not a MIDI Save As command.
- [x] Run shared save and MIDI regression tests and development standards audits; run focused tests again after the final reporting refactor.

## Evidence so far

The user ran the original diagnostic on the affected machine and observed the same OpenSSL `Permission denied`. That diagnostic prints the isolated child worker's stderr, so its output does not establish a parent Node startup failure. A later direct Node invocation successfully reached its module loader. The user reported that `/etc/ssl/openssl.cnf` resolves to `/etc/pki/tls/openssl.cnf`, its parent directories are searchable and the file is world-readable, the shell is SELinux-unconfined, and `OPENSSL_CONF`, `OPENSSL_MODULES` and `NODE_OPTIONS` are unset.

The symlink reveals the worker-policy defect: a Landlock rule for `/etc/ssl` does not authorize the target inode under `/etc/pki`. The launcher now grants read-only access to the resolved `/etc/ssl/openssl.cnf` file itself. A disposable Linux test recreates the cross-directory symlink, starts the actual worker, and verifies that an adjacent private file remains denied; the existing isolation tests pass. No write access or broad `/etc/pki` access is granted. The corrected policy still needs to be installed and verified on the affected machine.

The common authenticated `/api/save` route validates source paths and SVG payloads, then delegates revision checks, backups, and atomic replacement to the Notebook persistence service. On Linux it starts a Python launcher, which installs a Landlock ruleset and executes a separate Node worker using inherited identity and environment. The worker communicates over private pipes; there is no fallback to an unrestricted write. This path is shared by text and binary documents, including MIDI, HTML, CSV, raster, and other editors using the endpoint.

The checked-in Landlock policy already grants read access to `/etc/ssl`, including `/etc/ssl/openssl.cnf`; this grant was present in commit `ad6a20e6`, before this investigation. On the available host the server identity is `henry`, the runtime is `/usr/bin/node` (v24.21.0), the OpenSSL file and parent directories are readable, `OPENSSL_CONF`, `OPENSSL_MODULES`, and `NODE_OPTIONS` are unset, and the security context is `unconfined`. The reported `/home/henry/.nvm/versions/node/v24.18.0/bin/node` and the reported running server are absent. The actual worker starts on the host, including with `NODE_OPTIONS=--openssl-config=/etc/ssl/openssl.cnf`, and existing tests verify that unrelated private files remain inaccessible. This does not establish why the reported process failed: a different runtime, inherited policy, stale server checkout, environment, or filesystem remains possible.

The outer agent sandbox is a distinct execution environment: existing isolated-worker tests fail there even without an OpenSSL override, while the same tests pass on the host. Nested restrictions cannot be relaxed by a child Landlock policy. These observations are not evidence that the reported production server had the same outer restriction.

To investigate the affected deployment, run `node ApplicationSystem/routes/api/fileSaveRoutes/persistence/linux/diagnosePersistence.mjs` in the same launch environment and identity as the failing server. It reports its own selected runtime, security context and OpenSSL setting presence, then starts the real isolated worker using disposable roots. It does not inspect the running server's environment, so a successful probe from a different shell does not exclude an inherited server restriction.

The editor keeps unsaved MIDI in memory after a rejected save, and the switch guard offers cancellation or retry. A save-to-copy uses the same isolated persistence service and therefore cannot recover a document while that service is unavailable. No existing MIDI browser-download command was found; leaving the editor open is necessary until saving succeeds or another authorized recovery path is supplied.

The system OpenSSL configuration denial is reproducible with a disposable launcher that removes the existing `/etc/ssl` read rule. The real checked-in launcher succeeds with that configuration forced and retains its existing tests denying unrelated files and writes. This proves the rule matters but does not identify the restriction affecting the reported process.

The authenticated production Chromium workflow uses a disposable server and logs in through its normal login form. It saved and reopened edited notes, rests and lyrics using the File toolbar, Ctrl+S and the switch guard; saved and reopened a `.midi` copy; verified a real revision conflict and denied unauthenticated write; and saved edits in the CSV graphical editor. The separate production raster workflow saved and reopened PNG and JPEG edits. A simulated HTTP 503 preserved MIDI bytes and dirty state, produced a user-facing error, and kept the switch guard open. The broader host run passed 218 shared-persistence and MIDI tests; 37 additional HTML, SVG recovery and world-save test files and 19 waveform, GOX and CSV test files passed. Focused tests passed again after the error-reporting refactor. The dirty-source audit passed all 11 application files.

`/UserSettings/ModeLayouts/MidEditorMode.mjs` is an optional user override. Its absence causes the loader to fall back to the existing `/Layouts/ModeLayouts/MidEditorMode.mjs`; the 404 is not a spelling mismatch. A DevTools trace of the full disposable MIDI/CSV workflow recorded one 404 for that override and one for the optional `/UserSettings/DefaultLayout.json`, with no missing directory icons or other modules. It counted 81 toolbar updates across editing, opening, saving, and reopening the documents. The toolbar prints two unconditional messages on every update, and MIDI only publishes its dirty flag when it changes. These counts do not establish a feedback loop or duplicate subscription, and suppressing a rebuild solely because fields compare equal could break callers that intentionally refresh dependent controls. The original report's other URLs are needed for comparison.

After the policy change, the disposable diagnostic also succeeded on the available `/usr/bin/node` v24.21.0 host, and all five real Landlock isolation tests passed again. This host resolves the configuration within `/etc/ssl`; the affected Fedora Node v24.18.0 environment still needs its own post-change diagnostic and save/reopen check.

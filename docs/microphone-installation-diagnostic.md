# Comparing microphone installations

The diagnostic is a standalone Node.js script. It reads the named implementation files and follows literal static application imports within `ApplicationSystem`, reporting their SHA-256 hashes and Git state. It includes resolvable browser-root imports and records unresolved browser-root paths separately because they may be server routes. It does not follow symlinks or imports outside `ApplicationSystem`; dynamic imports and generated assets are not exhaustively traced. It reads the package declarations and the one `trustedMicrophoneShell` setting. It probes only `127.0.0.1` without credentials. Its document-style `HEAD /` probe may cause a running single-tab server to create a short-lived launch ticket in memory; it does not follow or print the ticket URL. It does not open a microphone, create a microphone recording session, read Notebook contents, use credentials, install packages, or change files in the installation. A running server may have been launched with settings different from the diagnostic process; source and server checks do not establish complete runtime compatibility.

In each installation directory, while its normal server is running on port 3000, run:

```sh
node scripts/diagnose-microphone-installation.mjs
node scripts/diagnose-microphone-installation.mjs --json > /tmp/nodevision-microphone-diagnostic.json
```

Use `--port 3001` if that installation's ordinary workspace server is listening on another port. The JSON report records hashes, Git revision and tracked/modified state; review it before sharing. It deliberately does not print file contents or other settings. A denied or unavailable route check is inconclusive. A positive guarded response verifies the endpoint answered but does not prove the running server uses the source files being inventoried.

If the older installation does not have the diagnostic yet, copy **only this standalone script**, through your normal trusted transfer method, to a temporary location on Fedora. For example, from the development machine, replace the destination with your Fedora SSH account and host:

```sh
scp scripts/diagnose-microphone-installation.mjs USER@FEDORA:/tmp/nodevision-microphone-diagnostic.mjs
```

On Fedora, from the Nodevision installation directory, run:

```sh
node /tmp/nodevision-microphone-diagnostic.mjs --root "$PWD" --json > /tmp/nodevision-microphone-diagnostic.json
```

Alternatively supply the Nodevision installation directory explicitly with `--root /path/to/Nodevision`. This temporary script uses only Node.js built-ins and does not import code from the installation. Compare the JSON reports' `source`, `startup`, `dependencies`, `routes`, `findings`, and `files` sections. A file marked `untracked` or `tracked, modified` in the development tree is not necessarily included in a Git-based update. A missing `esbuild` is significant: the microphone origin bundles its browser code at runtime. Mode is an estimate from the diagnostic's environment and installation setting; it cannot inspect the running server's environment or runtime overrides.

<!-- Nodevision/ApplicationSystem/PreviewRuntime/README.md -->
<!-- This file documents README for the Nodevision ApplicationSystem. It explains usage and maintenance details for developers. -->
# Preview Runtime (Local Development Only)

This subsystem provides a **development-only** preview runtime for running simple notebook code files from Nodevision:
- Python (`.py`)
- Java (`.java`)
- C++ (`.cpp`)

## Optional namespace-confined jobs (Linux)

Set `NODEVISION_PREVIEW_RUNNER=bubblewrap` in the Preview Runtime service environment to run newly submitted jobs in bubblewrap user, PID, network, IPC and UTS namespaces. The service needs `bwrap` and working unprivileged namespaces. Jobs receive only their staged workspace, a private `/tmp`, minimal `/dev`, private `/proc`, selected read-only system paths including `/usr`, and a cleared environment. Compilers/interpreters must be available in `/usr/bin` or `/bin`; C++ outputs execute inside the staged workspace. Incompatible scripts that depend on host files, external networking, inherited environment or custom tools outside those directories will fail. Failed sandbox initialization never falls back to local-dev. The default remains `local-dev`, so set the variable for each service instance and restart it to opt in.

This is an incremental confinement option, not a general security sandbox certification: no cgroup resource limits or seccomp filter are supplied, read-only `/usr` remains visible, the parent service and previously started jobs are not confined, and the managed PHP server is unaffected. It does not satisfy the protected physical-instrumentation activation boundary. See [host-execution decision](../../docs/application-trust-boundaries.md#inst-03-host-execution-boundary).

## Important security warning
This preview runtime uses a **local runner** that executes code on the host using `child_process.spawn()`.

It is **NOT** a hardened sandbox and is **NOT safe** for untrusted or hostile notebooks.

The main Nodevision server **never executes user code**; it forwards jobs to this **separate Preview Runtime service process**.

Future versions may replace the local runner with a stronger isolation boundary (e.g. Firecracker microVMs).

## How it works
1. UI calls `POST /api/preview/run` with `{ filePath, language }` (and optional `timeoutMs`).
2. Nodevision main server validates the path is under `Notebook/`, reads the file, and forwards `{ language, source:{ filePath, content } }` to Preview Runtime.
3. Preview Runtime stages an ephemeral workspace under `workspaceRoot` (default `/tmp/nodevision-preview`), writes the file there, runs it, captures stdout/stderr, and deletes the workspace.

## Starting the Preview Runtime service
Set a shared token for authentication:
- `export NODEVISION_PREVIEW_RUNTIME_TOKEN="dev-secret"`

Start the service (from repo root):
- `node ApplicationSystem/PreviewRuntime/previewRuntimeServer.js`

## Nodevision connection
Nodevision main server forwards requests to:
- `http://127.0.0.1:4010/v1`

Ensure Nodevision main server has the same token in its environment:
- `export NODEVISION_PREVIEW_RUNTIME_TOKEN="dev-secret"`

## Configuration
`ApplicationSystem/PreviewRuntime/previewConfig.mjs` defaults:
- `workspaceRoot`: `/tmp/nodevision-preview`
- `timeoutMs`: `5000`
- `stdoutLimit`: `100000`
- `stderrLimit`: `100000`

Override via env vars:
- `NODEVISION_PREVIEW_RUNTIME_HOST`, `NODEVISION_PREVIEW_RUNTIME_PORT`
- `NODEVISION_PREVIEW_WORKSPACE_ROOT`
- `NODEVISION_PREVIEW_TIMEOUT_MS`
- `NODEVISION_PREVIEW_STDOUT_LIMIT`, `NODEVISION_PREVIEW_STDERR_LIMIT`
- Tool paths: `NODEVISION_PREVIEW_PYTHON3`, `NODEVISION_PREVIEW_JAVAC`, `NODEVISION_PREVIEW_JAVA`, `NODEVISION_PREVIEW_GPP`

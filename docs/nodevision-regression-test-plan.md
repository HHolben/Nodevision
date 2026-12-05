# Nodevision R1 regression test plan

R1 is open. The checks below establish evidence for the listed scenarios, not application-wide readiness. Use a disposable test account, runtime root, browser profile and Notebook for destructive, conflict and fault tests; never use a real Notebook as a fixture. Physical devices and audible output require separate authorization. The format and per-operation inventory is [R1 editor format inventory](r1-editor-format-inventory.md).

## Local gates

`npm run test:r1` runs all currently implemented campaign checks sequentially, continues after failures, and prints a result per check. Individual gates are `npm run test:r1:level0` through `npm run test:r1:level4`. An aggregate exit of 0 means only the selected implemented checks passed; 1 means a failure; 2 means blocked or explicitly unimplemented coverage. Level 3 reports its incomplete mandatory editor acceptance matrix, and Level 0 reports unavailable enforcing-SELinux verification. Optional visual, extended lifecycle and Fedora/Ubuntu coverage is reported as continuing improvement rather than a mandatory-closure block. The earlier `npm run test:r1:persistence` groups remain available and have narrower scope.

| Level | Implemented gate | Important gaps |
| --- | --- | --- |
| 0 | Parent/child Node, selected dependencies, private disposable storage, cross-directory symlink, child OpenSSL config, loopback listener, Chromium executable and real isolated worker startup | Real SELinux-enforcing, Fedora and Ubuntu host runs; authenticated browser is Level 3. A Node process that cannot start cannot report its own parent failure. |
| 1 | Existing R1 components and mutation checks, DMS contracts and permission lifecycle, dirty-source audit, `git diff --check` | The full repository test inventory is not included; non-JavaScript standards files require review. |
| 2 | Real persistence, Landlock/security checks, worker startup/termination/protocol fault injection, preview/runtime and protected-origin checks | Complete cross-editor shared-service and all error injection scenarios. |
| 3 | Existing authenticated editor browser suite and protected-origin/fake-device browser fixture | Complete acceptance for every registration, all Save As/shortcut/failure workflows and physical media. |
| 4 | Screenshot-comparator tests and large-raster geometry at DPR 1 and 2 | Reviewed baseline set, full visual comparisons, multi-viewport/theme matrix, lifecycle and performance gates. |

The command requires Node, Python, Chromium, ImageMagick and the installed application dependencies; visual comparison additionally requires Pillow. The worker and some browser checks need a host that permits loopback, subprocesses and Linux Landlock. When sandbox restrictions prevent a real test, run the same command in a suitable non-root host context; do not disable confinement. Missing tools or unavailable hosts must be recorded as BLOCKED. A missing assertion or missing baseline is NOT IMPLEMENTED, not a pass.

For a screenshot comparison, supply a manually reviewed PNG and a newly captured PNG:

```sh
python3 scripts/r1/compare-screenshots.py reviewed.png actual.png
```

The tool checks equal dimensions and per-channel RGBA differences, reports the fraction exceeding tolerance, caps accepted tolerances, and never creates or changes the baseline. A missing image or Pillow returns BLOCKED (exit 2). Neither generated screenshots nor a same-file comparison are approved visual baselines. Review fixture, viewport, device scale, fonts and browser version with every intentional baseline change; no reviewed baseline corpus has yet been established.

Run relevant Level 1 and 2 checks after changing shared services and Level 3 for affected editor workflows. Changes to persistence, command routing, device authority, panel lifecycle or editor initialization require broader integration and application checks as indicated by the [shared-service map](nodevision-shared-service-dependency-map.md). CI executes deterministic R1 checks on the shared-service paths in its workflow; host and browser acceptance are not certified by that CI job.


## Required verification for subsequent changes

Run focused tests for changed editor behavior. Changes to a shared service also require the integration checks and affected consumers listed in the [dependency map](nodevision-shared-service-dependency-map.md). Changes to persistence or Save routing require `npm run test:r1:persistence` and affected production-browser save/reopen cases; changes to trust boundaries require the relevant isolation and security tests. Editor interaction changes require the relevant browser acceptance. Before designating a release known good, run installation-level save/reopen acceptance in the real launch and security environment. Small unrelated changes do not automatically require the complete extended suite.

## Finite R1 closure requirements

1. PASS existing supported persistence workflows and the basic acceptance matrix for each distinct supported registered editor implementation, with format-specific serialization checks where needed.
2. PASS shared Save ownership and persisted Control Mappings, including the applicable toolbar and shortcut paths.
3. Execute `npm run test:r1`, correct critical and high-priority confirmed defects, and account for every mandatory failed, blocked or unimplemented group.
4. PASS actual save and reopen on the affected installation and a real enforcing-SELinux host with inherited labels preserved.
5. Identify a reproducible revision or captured source state for installation verification; designate it known good only after all mandatory acceptance passes.

The same missing editor coverage is tracked in the format inventory and campaign result; these are one requirement, not separate tests to duplicate. The persisted Control Mappings acceptance was completed in the browser profile and real server restart fixture; the physical keyboard and affected installation are distinct host checks. The narrower persistence gate is included by the campaign and need not be counted as a separate full acceptance pass.

## Continuing regression-improvement backlog

Reviewed visual baselines, wider viewport and theme coverage, performance benchmarking, exhaustive lifecycle/resource stress, optional platform combinations and acceptance of previously unsupported functionality continue independently. Unreviewed candidates are in `docs/artifacts/r1-candidates/`: Full/Isolated HTML, large-raster and rectangular/elliptical/lasso selections at DPR 1 and 2, wrapped MIDI, WAV waveform and SVG editor captures. These are not approved baselines. The SVG capture still shows a loading File Manager and a small fixture, so it needs a stable reviewed replacement; the WAV capture uses a fixed-position test host. Human review and approved comparison baselines remain outstanding. Never automatically rewrite a baseline to resolve a failed comparison.

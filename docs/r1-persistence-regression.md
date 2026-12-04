# R1 persistence regression gate

Run `npm run test:r1:persistence` on a Linux host that can run the real isolated worker and Chromium. Run `npm run diagnose:persistence -- --dir /path/to/Notebook` on each installation, as the server user and with its launch environment. The gate covers the shared Linux persistence policy, recovery, OpenSSL symlink isolation and selected editor browser workflows. Simulated metadata tests do not establish filesystem compatibility. See [the persistence investigation](document-save-regression-investigation.md) for scope, remaining acceptance gaps and interpretation of failures.

Shared persistence changes should trigger this gate and the per-editor production acceptance suite in CI. There is no repository CI configuration currently enforcing this rule. The gate is an incremental regression suite, not evidence that every registered editor, Save As flow, dirty-state failure, filesystem or security policy has been verified.

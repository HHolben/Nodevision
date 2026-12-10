# R1 development cache recovery — 2026-12-09

Kali's root filesystem had 519 MiB available at the start of this review. Henry approved removal of the following eleven **extracted `checkout` directories only**:

- `node_modules/.cache/nodevision-r1-20261206/checkout`
- `node_modules/.cache/nodevision-r1-20261206-json/checkout`
- `node_modules/.cache/nodevision-r1-20261206-mtl-universal/checkout`
- `node_modules/.cache/nodevision-r1-20261206-td/checkout`
- `node_modules/.cache/nodevision-r1-20261207-current/checkout`
- `node_modules/.cache/nodevision-r1-20261207-integrated/checkout`
- `node_modules/.cache/nodevision-r1-20261207-latest/checkout`
- `node_modules/.cache/nodevision-r1-20261207-pdf/checkout`
- `node_modules/.cache/nodevision-r1-20261208-audio/checkout`
- `node_modules/.cache/nodevision-r1-20261208-current/checkout`
- `node_modules/.cache/nodevision-r1-20261208-guard/checkout`

`du -skc` reports 4,765,380 KiB, approximately 4.54 GiB, for these directories. Actual recovered space depends on filesystem accounting. For every checkout, the source file list and content SHA-256 match its adjacent `before.jsonl` manifest, and every source file in the adjacent `source.tar.gz` matches that manifest. File modes also match in the checkout and archive. No extra files or symlinks were found apart from the checkout's `.git` metadata and its `node_modules` link to the live dependency directory. The checkout Git refs point only to existing main-history commits `a95129af3285f1460642bc0d2f9feb06fb5a316c` or `872c9397b7b9bd41d25a5bc00cd52046eddcaab5`; those clones use the main repository's object store. Per-snapshot verification and archive digests are in [r1-cache-recovery-audit.json](artifacts/r1-cache-recovery-audit.json).

The compressed source archives, manifests, identities, exit codes, timing information, campaign and individual test logs, and the 20261207 EPUB diagnostic directory are retained. The `td-checkout`, `json-checkout`, `mtl-checkout`, and `nodevision-r1-pdf-scratch` development workspaces have uncommitted changes and are excluded. The live working tree, main Git repository, Notebook documents, settings, all physical audio and metadata, and `ApplicationSystem/build/inst019-private` are outside the deletion list. This is a record of the review; it is not a release qualification.

The campaign itself does not create these repository snapshots; they were manually retained isolated campaign captures. It already removes each test group's `mkdtemp` directory. A separate leak was found: its raster screenshots were placed directly in `/tmp`, and the raster fixture ignored `TMPDIR` for its own workspace. The runner now places its unreviewed raster screenshots in the owned group directory, and the fixture honors `TMPDIR`, so normal completion or the campaign's timeout cleanup removes these test-owned artifacts. A standalone raster invocation still supports its explicit `NV_RASTER_SCREENSHOT` and `NV_RASTER_VISUAL_PREFIX` output paths. Intentional screenshots, full logs and source archives are not automatically deleted.

## Completed

After Henry's approval, all eleven checkout directories were rechecked against the retained archives and removed. Root filesystem availability rose from 519 MiB to 5.1 GiB (`df -h`), and usage fell from 99% to 86%; the cache now occupies 3.3 GiB. All eleven source archives, manifests and campaign logs and all four modified scratch workspaces were confirmed present afterward. The previous physical WAV hashes were checked and remain unchanged. A focused fake-command test covers cleanup after raster fixture failure; campaign classification and standards-review tests also pass.

#!/usr/bin/python3
# Nodevision/scripts/inst021-p2/snapshot.py
# Export source and selected untracked instrumentation files without a Git commit.
import os
import subprocess
import sys
import tarfile
from pathlib import Path

if len(sys.argv) != 2:
    raise SystemExit('Usage: snapshot.py NEW_ABSOLUTE_ARCHIVE.tar.gz')
out = Path(sys.argv[1])
if not out.is_absolute() or out.exists():
    raise SystemExit('Output must be a new absolute path.')
root = Path(subprocess.check_output(['git', 'rev-parse', '--show-toplevel'], text=True).strip()).resolve()
tracked = subprocess.check_output(['git', '-C', str(root), 'ls-files', '-z', '--cached']).split(b'\0')
untracked = subprocess.check_output(['git', '-C', str(root), 'ls-files', '-z', '--others', '--exclude-standard']).split(b'\0')
extra_prefixes = ('ApplicationSystem/Instrumentation/', 'ApplicationSystem/public/DeviceManagement/', 'scripts/inst021-p2/', 'scripts/inst-021-', 'scripts/test-inst-021-', 'scripts/wav-native-', 'scripts/build-instrumentation-native-')
blocked_dirs = {'.git', '.codex', '.agents', '.ssh', '.aws', 'Notebook', 'node_modules', '__pycache__'}
blocked_names = {'.env', '.env.local', 'credentials', 'credentials.json', 'secrets.json'}
blocked_suffixes = ('.pem', '.key', '.p12', '.pfx', '.sqlite', '.sqlite3', '.db', '.log')
paths = set()
extra_files = {'docs/inst-021-p2-fedora-guest.md', 'docs/inst-021-p2-implementation-queue.md'}
for raw in tracked + [item for item in untracked if os.fsdecode(item).startswith(extra_prefixes) or os.fsdecode(item) in extra_files]:
    if not raw:
        continue
    name = os.fsdecode(raw)
    rel = Path(name)
    if rel.is_absolute() or '..' in rel.parts or name.startswith(('build/', 'ApplicationSystem/build/')) or any(part in blocked_dirs or part.startswith('.env') for part in rel.parts) or rel.name.lower() in blocked_names or rel.name.lower().endswith(blocked_suffixes):
        continue
    full = root / rel
    if any((root.joinpath(*rel.parts[:i])).is_symlink() for i in range(1, len(rel.parts) + 1)) or not full.is_file():
        continue
    paths.add(name)
if not paths:
    raise SystemExit('No source files found.')
fd = os.open(out, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
try:
    with os.fdopen(fd, 'wb') as stream, tarfile.open(fileobj=stream, mode='w:gz') as archive:
        for name in sorted(paths):
            archive.add(root / name, arcname=name, recursive=False)
except BaseException:
    out.unlink(missing_ok=True)
    raise
print(f'Created {out} with {len(paths)} source files. Inspect it before transfer; contents are not automatically scanned for secrets.')

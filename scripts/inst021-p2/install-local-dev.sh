#!/bin/sh
# Nodevision/scripts/inst021-p2/install-local-dev.sh
# Install an unsigned native candidate only in an explicitly disposable Fedora guest.
set -eu
if [ "${1:---plan}" = '--plan' ]; then
  printf '%s\n' 'Plan: inspect and install an unsigned candidate RPM, generate guest-only Ed25519 keys, write root policy, and create private protected storage.'
  printf '%s\n' 'No session review is signed, no device rule is installed, and no service is enabled.'
  printf '%s\n' 'Apply in the disposable guest only: sudo sh install-local-dev.sh --apply --disposable-qemu-guest /absolute/path/to/candidate.rpm REVIEWED_SHA256'
  exit 0
fi
[ "${1:-}" = '--apply' ] && [ "${2:-}" = '--disposable-qemu-guest' ] && [ "$#" -eq 4 ] || { printf '%s\n' 'Invalid arguments.' >&2; exit 2; }
[ "$(id -u)" -eq 0 ] || { printf '%s\n' 'Guest root is required.' >&2; exit 1; }
. /etc/os-release
[ "${ID:-}" = fedora ] || { printf '%s\n' 'Fedora is required.' >&2; exit 1; }
case "$(systemd-detect-virt --vm)" in qemu|kvm) ;; *) printf '%s\n' 'A disposable QEMU/KVM guest is required.' >&2; exit 1;; esac
rpm_path=$3
reviewed_hash=$4
case "$rpm_path" in /*) ;; *) printf '%s\n' 'An absolute RPM path is required.' >&2; exit 1;; esac
[ -f "$rpm_path" ] || { printf '%s\n' 'RPM not found.' >&2; exit 1; }
case "$reviewed_hash" in *[!0-9a-f]*|'') printf '%s\n' 'A lowercase reviewed SHA-256 is required.' >&2; exit 1;; esac
[ "${#reviewed_hash}" -eq 64 ] || { printf '%s\n' 'A lowercase reviewed SHA-256 is required.' >&2; exit 1; }
ordinary_uid=$(id -u nv-workspace)
protected_uid=$(id -u nv-protected)
[ "$ordinary_uid" != "$protected_uid" ] || exit 1
for path in /etc/nodevision-instrumentation /root/nodevision-p2-dev-keys /var/lib/nodevision-instrumentation-interactive /opt/nodevision-instrumentation/physical/releases/0.15.0; do
  [ ! -e "$path" ] || { printf 'Refusing to replace existing path: %s\n' "$path" >&2; exit 1; }
done
rpm -q nodevision-instrumentation-physical-native-candidate >/dev/null 2>&1 && { printf '%s\n' 'Candidate RPM is already installed; inspect it before proceeding.' >&2; exit 1; }
temporary=$(mktemp -d /run/nodevision-p2-candidate.XXXXXX)
trap 'rm -rf "$temporary"' EXIT HUP INT TERM
/usr/bin/python3 -I - "$rpm_path" "$temporary/candidate.rpm" "$reviewed_hash" <<'PY'
import hashlib, os, stat, sys
source, target, expected = sys.argv[1:]
src = os.open(source, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
try:
    before = os.fstat(src)
    if not stat.S_ISREG(before.st_mode) or before.st_nlink != 1 or before.st_size < 1 or before.st_size > 268435456:
        raise SystemExit('Candidate must be a bounded regular file without extra hard links.')
    dst = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    try:
        digest = hashlib.sha256(); total = 0
        while True:
            chunk = os.read(src, 1024 * 1024)
            if not chunk: break
            total += len(chunk)
            if total > before.st_size: raise SystemExit('Candidate changed while copying.')
            digest.update(chunk)
            view = memoryview(chunk)
            while view:
                written = os.write(dst, view)
                if written < 1: raise OSError('Candidate snapshot write failed.')
                view = view[written:]
        os.fsync(dst)
    finally: os.close(dst)
    after = os.fstat(src)
    if (total != before.st_size or (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) !=
            (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns) or digest.hexdigest() != expected):
        raise SystemExit('Candidate changed or does not match the reviewed SHA-256.')
finally: os.close(src)
PY
rpm_path="$temporary/candidate.rpm"
/usr/bin/python3 -I - "$rpm_path" <<'PY'
import subprocess, sys
package = sys.argv[1]
def rpm(*args): return subprocess.check_output(['/usr/bin/rpm', '-qp', *args, package], text=True)
if rpm('--qf', '%{NAME} %{VERSION}').strip() != 'nodevision-instrumentation-physical-native-candidate 0.15.0': raise SystemExit('Unexpected RPM identity.')
if any(rpm(option).strip() for option in ('--scripts', '--triggers', '--filetriggers')): raise SystemExit('Unexpected RPM scriptlets or triggers.')
allowed = ('/opt/nodevision-instrumentation', '/opt/nodevision-instrumentation/physical', '/opt/nodevision-instrumentation/physical/releases')
prefix = '/opt/nodevision-instrumentation/physical/releases/0.15.0'
for line in rpm('--dump').splitlines():
    item = line.split()
    if len(item) < 7 or (item[0] not in allowed and item[0] != prefix and not item[0].startswith(prefix + '/')) or item[4] not in ('040755', '0100644') or item[5:7] != ['root', 'root'] or '/../' in item[0]: raise SystemExit('Unexpected RPM payload or permissions.')
PY
printf '%s\n' 'Installing a locally built unsigned RPM in this disposable guest; this does not authenticate its origin.'
dnf install -y --nogpgcheck "$rpm_path"
umask 077
install -d -o root -g root -m 0700 /root/nodevision-p2-dev-keys
install -d -o root -g root -m 0755 /etc/nodevision-instrumentation /var/lib/nodevision-instrumentation-interactive
install -d -o nv-protected -g nv-protected -m 0700 /var/lib/nodevision-instrumentation-interactive/profiles /var/lib/nodevision-instrumentation-interactive/recordings
openssl genpkey -algorithm ED25519 -out /root/nodevision-p2-dev-keys/release.pem
openssl genpkey -algorithm ED25519 -out /root/nodevision-p2-dev-keys/review.pem
openssl pkey -in /root/nodevision-p2-dev-keys/release.pem -pubout -out /etc/nodevision-instrumentation/release-key.pem
openssl pkey -in /root/nodevision-p2-dev-keys/review.pem -pubout -out /etc/nodevision-instrumentation/review-key.pem
chmod 0644 /etc/nodevision-instrumentation/release-key.pem /etc/nodevision-instrumentation/review-key.pem
release=/opt/nodevision-instrumentation/physical/releases/0.15.0
openssl pkeyutl -sign -rawin -inkey /root/nodevision-p2-dev-keys/release.pem -in "$release/manifest.json" -out /etc/nodevision-instrumentation/release.sig
chmod 0644 /etc/nodevision-instrumentation/release.sig
release_pin=$(openssl pkey -pubin -in /etc/nodevision-instrumentation/release-key.pem -outform DER | sha256sum | cut -d ' ' -f 1)
review_pin=$(openssl pkey -pubin -in /etc/nodevision-instrumentation/review-key.pem -outform DER | sha256sum | cut -d ' ' -f 1)
/usr/bin/python3 -I - "$ordinary_uid" "$protected_uid" "$review_pin" "$release_pin" <<'PY'
import json, os, sys
policy = {'version': 1, 'purpose': 'physical-microphone', 'ordinaryUid': int(sys.argv[1]), 'protectedUid': int(sys.argv[2]), 'profileRoot': '/var/lib/nodevision-instrumentation-interactive/profiles', 'recordingDirectory': '/var/lib/nodevision-instrumentation-interactive/recordings', 'reviewKeySha256': sys.argv[3], 'releaseKeySha256': sys.argv[4]}
fd = os.open('/etc/nodevision-instrumentation/microphone-policy.json', os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o644)
with os.fdopen(fd, 'w') as f: json.dump(policy, f, indent=2); f.write('\n')
os.chmod('/etc/nodevision-instrumentation/microphone-policy.json', 0o644)
PY
printf '%s\n' 'inst021-p2-disposable-guest-v1' > /etc/nodevision-instrumentation/p2-disposable-guest
chmod 0644 /etc/nodevision-instrumentation/p2-disposable-guest
printf '%s\n' 'Installed candidate and guest-local release signature. No deployment review exists: the physical gate remains closed.'
printf '%s\n' 'Inspect effective ACLs, SELinux labels, graphical isolation, socket permissions and actual audit evidence before signing any session review.'

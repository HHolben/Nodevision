#!/bin/sh
# Nodevision/scripts/inst021-p2/install-usb-audio.sh
# Explicit administrator installation; no device is opened by this script.
set -eu
if [ "${1:---plan}" = '--plan' ]; then
  printf '%s\n' 'Plan: create a restricted audio group, enroll the protected account, and install one serial-qualified ALSA/udev configuration.'
  printf '%s\n' 'The protected user must log in again; review and sign a new session review before starting the candidate.'
  printf '%s\n' 'Apply after reviewing this script and device identity: sudo sh install-usb-audio.sh --apply --reviewed-usb-audio PROTECTED_USER VENDOR PRODUCT SERIAL ALSA_CARD_ID CAPTURE_DEVICE'
  exit 0
fi
[ "${1:-}" = '--apply' ] && [ "${2:-}" = '--reviewed-usb-audio' ] && [ "$#" -eq 8 ] || { printf '%s\n' 'Invalid arguments.' >&2; exit 2; }
[ "$(id -u)" -eq 0 ] || { printf '%s\n' 'Administrator privileges required.' >&2; exit 1; }
. /etc/os-release
[ "${ID:-}" = fedora ] || { printf '%s\n' 'Fedora is required.' >&2; exit 1; }
command -v restorecon >/dev/null 2>&1 && [ "$(getenforce)" = Enforcing ] || { printf '%s\n' 'SELinux tools and enforcing mode are required.' >&2; exit 1; }
protected_user=$3
vendor=$4
product=$5
serial=$6
card_id=$7
capture_device=$8
case "$protected_user" in ''|*[!a-zA-Z0-9_.-]*) printf '%s\n' 'Invalid protected account.' >&2; exit 1;; esac
protected_uid=$(id -u "$protected_user")
[ "$protected_uid" -gt 0 ] || { printf '%s\n' 'Protected identity must be unprivileged.' >&2; exit 1; }
release=/opt/nodevision-instrumentation/physical/releases/0.15.0
generator="$release/scripts/inst021-p2/prepare-usb-audio.mjs"
[ -f "$generator" ] || { printf '%s\n' 'Install and independently inspect the native candidate first.' >&2; exit 1; }
[ -d /etc/nodevision-instrumentation ] || { printf '%s\n' 'Install the root-controlled deployment policy first.' >&2; exit 1; }
/usr/bin/python3 -I - "$protected_uid" <<'PY'
import json, os, stat, sys
path = '/etc/nodevision-instrumentation/microphone-policy.json'
fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
with os.fdopen(fd, 'rb') as stream:
    info = os.fstat(stream.fileno())
    if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022 or info.st_size > 16384:
        raise SystemExit('Deployment policy is not root-controlled.')
    policy = json.load(stream)
if policy.get('protectedUid') != int(sys.argv[1]):
    raise SystemExit('The selected account is not the configured protected identity.')
for directory in ('/etc/nodevision-instrumentation', '/etc/udev/rules.d'):
    info = os.lstat(directory)
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
        raise SystemExit('An installation directory is not root-controlled.')
PY
for path in /etc/nodevision-instrumentation/usb-audio-policy.json /etc/nodevision-instrumentation/usb-audio-alsa.conf /etc/nodevision-instrumentation/p2-clocked-audio.json /etc/udev/rules.d/70-nodevision-usb-audio.rules; do
  [ ! -e "$path" ] && [ ! -L "$path" ] || { printf 'Refusing to replace: %s\n' "$path" >&2; exit 1; }
done
/usr/bin/node --input-type=module - <<'JS'
import { readRootControlledFile } from '/opt/nodevision-instrumentation/physical/releases/0.15.0/ApplicationSystem/Instrumentation/deployment/PhysicalTrustedFiles.mjs';
import { parsePhysicalDeploymentPolicy } from '/opt/nodevision-instrumentation/physical/releases/0.15.0/ApplicationSystem/Instrumentation/deployment/PhysicalDeploymentGate.mjs';
import { verifySignedInstrumentationRelease } from '/opt/nodevision-instrumentation/physical/releases/0.15.0/ApplicationSystem/Instrumentation/deployment/SignedReleaseVerifier.mjs';
const release = '/opt/nodevision-instrumentation/physical/releases/0.15.0';
const policy = parsePhysicalDeploymentPolicy(await readRootControlledFile('/etc/nodevision-instrumentation/microphone-policy.json', 16384));
await verifySignedInstrumentationRelease({ release, publicKey: await readRootControlledFile('/etc/nodevision-instrumentation/release-key.pem', 4096),
  signature: await readRootControlledFile('/etc/nodevision-instrumentation/release.sig', 64), expectedKeySha256: policy.releaseKeySha256, purpose: 'physical-native-candidate' });
JS
if getent group nodevision-mic >/dev/null; then printf '%s\n' 'The nodevision-mic group already exists; inspect its membership before proceeding.' >&2; exit 1; fi
temporary=$(mktemp -d /run/nodevision-usb-audio.XXXXXX)
trap 'rm -rf "$temporary"' EXIT HUP INT TERM
# Validate all supplied strings before making account or policy changes.
/usr/bin/node "$generator" "$temporary/validate" "$vendor" "$product" "$serial" "$card_id" "$capture_device" 1 >/dev/null
groupadd --system nodevision-mic
group_id=$(getent group nodevision-mic | cut -d: -f3)
/usr/bin/node "$generator" "$temporary/config" "$vendor" "$product" "$serial" "$card_id" "$capture_device" "$group_id" >/dev/null
usermod -a -G nodevision-mic "$protected_user"
install -o root -g root -m 0644 "$temporary/config/usb-audio-policy.json" /etc/nodevision-instrumentation/usb-audio-policy.json
install -o root -g root -m 0644 "$temporary/config/usb-audio-alsa.conf" /etc/nodevision-instrumentation/usb-audio-alsa.conf
install -o root -g root -m 0644 "$temporary/config/70-nodevision-usb-audio.rules" /etc/udev/rules.d/70-nodevision-usb-audio.rules
restorecon -F /etc/nodevision-instrumentation/usb-audio-policy.json /etc/nodevision-instrumentation/usb-audio-alsa.conf /etc/udev/rules.d/70-nodevision-usb-audio.rules
udevadm control --reload
printf '%s\n' 'Configuration installed. Reconnect only the reviewed USB device and start a fresh protected graphical session.'
printf '%s\n' 'Verify effective ACLs, other capture-device access and SELinux; complete and sign a fresh deployment review before use.'

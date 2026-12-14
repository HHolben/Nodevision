#!/bin/sh
# Nodevision/scripts/inst021-p2/install-clocked-audio.sh
# Install the qualification-only ALSA plugin in a marked disposable Fedora guest.
set -eu
if [ "${1:---plan}" = '--plan' ]; then
  printf '%s\n' 'Plan: verify the installed signed candidate, compile its synthetic ALSA plugin, and install guest-only root-controlled configuration.'
  printf '%s\n' 'Apply only in the marked hardware-free guest: sudo sh install-clocked-audio.sh --apply --disposable-qemu-guest'
  exit 0
fi
[ "${1:-}" = '--apply' ] && [ "${2:-}" = '--disposable-qemu-guest' ] && [ "$#" -eq 2 ] || { printf '%s\n' 'Invalid arguments.' >&2; exit 2; }
[ "$(id -u)" -eq 0 ] || { printf '%s\n' 'Guest root is required.' >&2; exit 1; }
. /etc/os-release
[ "${ID:-}" = fedora ] || { printf '%s\n' 'Fedora is required.' >&2; exit 1; }
case "$(systemd-detect-virt --vm)" in qemu|kvm) ;; *) printf '%s\n' 'A disposable QEMU/KVM guest is required.' >&2; exit 1;; esac
for path in /dev/snd /dev/dsp; do [ ! -e "$path" ] && [ ! -L "$path" ] || { printf '%s\n' 'Audio device nodes are not allowed in the qualification guest.' >&2; exit 1; }; done
/usr/bin/python3 -I - <<'PY'
import os, stat
path = '/etc/nodevision-instrumentation/p2-disposable-guest'
fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
with os.fdopen(fd, 'rb') as stream:
    info = os.fstat(stream.fileno())
    if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022 or stream.read(100) != b'inst021-p2-disposable-guest-v1\n':
        raise SystemExit('The root-controlled disposable guest marker is invalid.')
PY
release=/opt/nodevision-instrumentation/physical/releases/0.15.0
for path in /opt/nodevision-instrumentation/p2-audio /etc/nodevision-instrumentation/p2-clocked-audio.json /etc/nodevision-instrumentation/p2-clocked-alsa.conf /etc/nodevision-instrumentation/usb-audio-policy.json; do
  [ ! -e "$path" ] && [ ! -L "$path" ] || { printf 'Refusing existing or conflicting path: %s\n' "$path" >&2; exit 1; }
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
temporary=$(mktemp -d /run/nodevision-clocked-audio.XXXXXX)
trap 'rm -rf "$temporary"' EXIT HUP INT TERM
gcc -std=c11 -D_POSIX_C_SOURCE=200809L -DPIC -Wall -Wextra -Werror -fPIC -shared "$release/scripts/inst021-p2/clocked-pcm.c" -Wl,-z,relro,-z,now -l:libasound.so.2 -o "$temporary/libasound_module_pcm_nvclock.so"
hash=$(sha256sum "$temporary/libasound_module_pcm_nvclock.so" | cut -d ' ' -f 1)
install -d -o root -g root -m 0755 /opt/nodevision-instrumentation/p2-audio
install -o root -g root -m 0755 "$temporary/libasound_module_pcm_nvclock.so" /opt/nodevision-instrumentation/p2-audio/libasound_module_pcm_nvclock.so
printf '%s\n' 'pcm.nv_p2_clocked { type nvclock hint { show on description "Nodevision P2 clocked synthetic input" } }' > "$temporary/p2-clocked-alsa.conf"
printf '{"version":1,"pluginSha256":"%s"}\n' "$hash" > "$temporary/p2-clocked-audio.json"
install -o root -g root -m 0644 "$temporary/p2-clocked-alsa.conf" /etc/nodevision-instrumentation/p2-clocked-alsa.conf
install -o root -g root -m 0644 "$temporary/p2-clocked-audio.json" /etc/nodevision-instrumentation/p2-clocked-audio.json
if command -v restorecon >/dev/null 2>&1; then restorecon -RF /opt/nodevision-instrumentation/p2-audio /etc/nodevision-instrumentation/p2-clocked-alsa.conf /etc/nodevision-instrumentation/p2-clocked-audio.json; fi
printf '%s\n' 'Clocked qualification endpoint installed; obtain a fresh signed session review before starting the protected launcher.'

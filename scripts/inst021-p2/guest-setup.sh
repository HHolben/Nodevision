#!/bin/sh
# Nodevision/scripts/inst021-p2/guest-setup.sh
# Prepare only a disposable QEMU Fedora guest; --plan is read-only.
set -eu
if [ "${1:---plan}" = '--plan' ]; then
  printf '%s\n' 'Plan: install Fedora desktop/test dependencies, root-owned qualification helpers and a dedicated Polkit action, then create three guest users.'
  printf '%s\n' 'No physical audio passthrough, host account, host device rule, or SELinux setting is changed.'
  printf '%s\n' 'Apply only inside the disposable Fedora guest: sudo sh guest-setup.sh --apply --disposable-qemu-guest'
  exit 0
fi
[ "${1:-}" = '--apply' ] && [ "${2:-}" = '--disposable-qemu-guest' ] && [ "$#" -eq 2 ] || { printf '%s\n' 'Invalid arguments.' >&2; exit 2; }
[ "$(id -u)" -eq 0 ] || { printf '%s\n' 'Run the apply step as guest root.' >&2; exit 1; }
. /etc/os-release
[ "${ID:-}" = fedora ] || { printf '%s\n' 'Fedora is required.' >&2; exit 1; }
case "$(systemd-detect-virt --vm)" in qemu|kvm) ;; *) printf '%s\n' 'A disposable QEMU/KVM guest is required.' >&2; exit 1;; esac
for account in nv-workspace nv-protected nv-third; do
  if getent passwd "$account" >/dev/null; then printf 'Account already exists; inspect before proceeding: %s\n' "$account" >&2; exit 1; fi
done
helper_dir=/usr/local/libexec/nodevision-p2
[ ! -e "$helper_dir" ] && [ ! -L "$helper_dir" ] || { printf '%s\n' 'Guest helper directory already exists; inspect it before proceeding.' >&2; exit 1; }
source_dir=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
policy=/usr/share/polkit-1/actions/org.nodevision.p2.policy
[ ! -e "$policy" ] && [ ! -L "$policy" ] || { printf '%s\n' 'Guest Polkit action already exists; inspect it before proceeding.' >&2; exit 1; }
[ -f "$source_dir/org.nodevision.p2.policy" ] && [ ! -L "$source_dir/org.nodevision.p2.policy" ] || { printf '%s\n' 'Missing reviewed guest Polkit action.' >&2; exit 1; }
for helper in admin-dispatch.py install-local-dev.sh identity-campaign.py untrusted-peer.py untrusted-http.py impersonating-handoff.py verify-impersonation-report.py verify-session-report.py verify-socket-integrity-report.py verify-handoff-replay-report.py verify-wrong-owner-report.py verify-audio-fault-report.py wrong-owner-socket.py qualification-audio-fault.py wrong-owner-directory.py verify-directory-owner-report.py; do
  [ -f "$source_dir/$helper" ] && [ ! -L "$source_dir/$helper" ] || { printf 'Missing reviewed guest helper: %s\n' "$helper" >&2; exit 1; }
done
dnf install -y nodejs npm chromium zenity python3-sounddevice portaudio alsa-lib alsa-lib-devel acl polkit pipewire pipewire-pulseaudio wireplumber xdg-desktop-portal xdg-desktop-portal-gnome openssh-server xdotool xorg-x11-server-Xvfb git tar cpio rpm-build openssl gcc gcc-c++ make php-cli
install -d -o root -g root -m 0755 "$helper_dir"
for helper in admin-dispatch.py install-local-dev.sh identity-campaign.py untrusted-peer.py untrusted-http.py impersonating-handoff.py verify-impersonation-report.py verify-session-report.py verify-socket-integrity-report.py verify-handoff-replay-report.py verify-wrong-owner-report.py verify-audio-fault-report.py wrong-owner-socket.py qualification-audio-fault.py wrong-owner-directory.py verify-directory-owner-report.py; do
  [ -f "$source_dir/$helper" ] && [ ! -L "$source_dir/$helper" ] || { printf 'Missing reviewed guest helper: %s\n' "$helper" >&2; exit 1; }
  mode=0644; [ "$helper" != admin-dispatch.py ] || mode=0755
  install -o root -g root -m "$mode" "$source_dir/$helper" "$helper_dir/$helper"
done
install -o root -g root -m 0644 "$source_dir/org.nodevision.p2.policy" "$policy"
for account in nv-workspace nv-protected nv-third; do useradd --create-home --user-group --shell /bin/bash "$account"; done
printf '%s\n' 'Guest users created with locked passwords. Set passwords interactively for the two graphical users before login.'
printf '%s\n' 'No service was enabled and no microphone, SELinux policy, or device permission was configured.'
printf '%s\n' 'Privileged guest helpers are root-owned; the ordinary user must authenticate a guest administrator through Polkit for each privileged stage.'

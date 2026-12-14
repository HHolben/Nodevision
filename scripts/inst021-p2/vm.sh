#!/bin/sh
# Nodevision/scripts/inst021-p2/vm.sh
# Create or run a disposable Fedora QEMU guest; no host system configuration.
set -eu
usage() { printf '%s\n' 'Usage: vm.sh create VM_DIRECTORY | run VM_DIRECTORY FEDORA_ISO' >&2; exit 2; }
[ "$#" -ge 2 ] || usage
operation=$1
vm_dir=$2
case "$vm_dir" in *,*) printf '%s\n' 'VM directory must not contain a comma.' >&2; exit 2;; esac
case "$operation" in
  create)
    [ "$#" -eq 2 ] || usage
    command -v qemu-img >/dev/null || { printf '%s\n' 'qemu-img is required.' >&2; exit 1; }
    mkdir -p "$vm_dir"
    [ ! -e "$vm_dir/fedora.qcow2" ] || { printf '%s\n' 'Refusing to replace an existing disk.' >&2; exit 1; }
    qemu-img create -f qcow2 "$vm_dir/fedora.qcow2" 32G
    ;;
  run)
    [ "$#" -eq 3 ] || usage
    iso=$3
    [ -f "$iso" ] && [ -f "$vm_dir/fedora.qcow2" ] || { printf '%s\n' 'ISO and guest disk must exist.' >&2; exit 1; }
    command -v qemu-system-x86_64 >/dev/null || { printf '%s\n' 'qemu-system-x86_64 is required.' >&2; exit 1; }
    accel=tcg
    [ -r /dev/kvm ] && [ -w /dev/kvm ] && accel=kvm
    exec qemu-system-x86_64 -accel "$accel" -machine q35 -m 4096 -smp 4 \
      -drive "file=$vm_dir/fedora.qcow2,format=qcow2,if=virtio" -cdrom "$iso" \
      -device virtio-vga -display gtk -nic user,model=virtio-net-pci,hostfwd=tcp:127.0.0.1:22222-:22
    ;;
  *) usage ;;
esac

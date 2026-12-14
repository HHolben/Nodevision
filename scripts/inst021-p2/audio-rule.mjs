// Nodevision/scripts/inst021-p2/audio-rule.mjs
// Emit a device-specific review template without querying or changing devices.
import { pathToFileURL } from 'node:url';

export function usbCaptureRule({ vendor, product, serial, device = 0 } = {}) {
  if (!/^[0-9a-f]{4}$/.test(vendor || '') || !/^[0-9a-f]{4}$/.test(product || '') || !/^[A-Za-z0-9._-]{1,64}$/.test(serial || '') || !Number.isSafeInteger(device) || device < 0 || device > 31) throw TypeError('Use exact lowercase USB IDs, ASCII serial and a capture device number from 0 to 31.');
  const match = `SUBSYSTEM=="sound", ATTRS{idVendor}=="${vendor}", ATTRS{idProduct}=="${product}", ATTRS{serial}=="${serial}"`;
  return `# Restrict this USB audio card and its selected capture endpoint; review effective ACLs and SELinux.\n${match}, KERNEL=="pcmC*D${device}c", TAG-="uaccess", GROUP="nodevision-mic", MODE="0660"\n${match}, KERNEL=="controlC*", TAG-="uaccess", GROUP="nodevision-mic", MODE="0660"\n`;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv.length !== 6 || !/^(?:0|[1-9][0-9]?)$/.test(process.argv[5])) throw Error('Usage: node audio-rule.mjs USB_VENDOR_HEX USB_PRODUCT_HEX USB_SERIAL ALSA_CAPTURE_DEVICE');
  process.stdout.write(usbCaptureRule({ vendor: process.argv[2], product: process.argv[3], serial: process.argv[4], device: Number(process.argv[5]) }));
}

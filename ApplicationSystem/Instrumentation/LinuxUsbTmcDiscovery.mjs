// Nodevision/ApplicationSystem/Instrumentation/LinuxUsbTmcDiscovery.mjs
// This read-only Linux discovery inspects sysfs and device metadata; it never opens a USB endpoint.

import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';

async function attribute(path, name) {
  try { const text = (await readFile(join(path, name), 'utf8')).trim(); return text.length <= 256 && /^[\x20-\x7e]+$/.test(text) ? text : null; } catch { return null; }
}
async function usbIdentity(path) {
  let current = await realpath(path);
  if (!current.startsWith('/sys/devices/')) throw Error('Unexpected USB sysfs path.');
  const devicePath = current;
  while (current.startsWith('/sys/devices/')) {
    const vendor = await attribute(current, 'idVendor'), product = await attribute(current, 'idProduct');
    if (vendor && product && /^[0-9a-f]{4}$/i.test(vendor) && /^[0-9a-f]{4}$/i.test(product)) return { devicePath, vendor: vendor.toLowerCase(), product: product.toLowerCase(), serial: await attribute(current, 'serial') };
    current = dirname(current);
  }
  throw Error('USB identity not available.');
}
async function observe(name) {
  if (!/^usbtmc(?:0|[1-9][0-9]{0,5})$/.test(name)) throw Error('Invalid USBTMC endpoint name.');
  const node = `/dev/${name}`, info = await lstat(node);
  if (!info.isCharacterDevice() || info.isSymbolicLink()) throw Error('USBTMC device node unavailable.');
  const usb = await usbIdentity(`/sys/class/usbmisc/${name}/device`);
  return Object.freeze({ name, node, nodeDevice: info.dev, nodeInode: info.ino, deviceNumber: info.rdev, ...usb });
}
export function createLinuxUsbTmcDiscovery({ list = () => readdir('/sys/class/usbmisc'), inspect = observe } = {}) {
  if (typeof list !== 'function' || typeof inspect !== 'function') throw TypeError('Invalid discovery backend.');
  let generation = 0, entries = new Map(), disposed = false;
  return Object.freeze({
    async refresh() {
      if (disposed) throw Error('USBTMC discovery disposed.');
      const current = ++generation; entries.clear();
      const names = await list(), next = new Map(), devices = [];
      if (!Array.isArray(names) || names.length > 4096) throw Error('Invalid USBTMC discovery result.');
      for (const name of names.filter(item => typeof item === 'string' && /^usbtmc(?:0|[1-9][0-9]{0,5})$/.test(item))) {
        let item; try { item = await inspect(name); } catch { continue; }
        if (!item || item.name !== name || item.node !== `/dev/${name}` || !/^[0-9a-f]{4}$/.test(item.vendor) || !/^[0-9a-f]{4}$/.test(item.product) || typeof item.devicePath !== 'string' || !item.devicePath.startsWith('/sys/devices/') || ![item.nodeDevice, item.nodeInode, item.deviceNumber].every(Number.isSafeInteger)) continue;
        const id = randomBytes(24).toString('hex'); next.set(id, Object.freeze({ ...item }));
        devices.push(Object.freeze({ id, vendor: item.vendor, product: item.product, serialPresent: Boolean(item.serial) }));
      }
      if (disposed || current !== generation) throw Error('USBTMC discovery superseded.');
      entries = next; return Object.freeze(devices);
    },
    async resolve(id) {
      if (disposed || !entries.has(id)) throw Error('USBTMC endpoint selection is stale.');
      const expected = entries.get(id); let actual;
      try { actual = await inspect(expected.name); } catch { entries.delete(id); throw Error('USBTMC endpoint changed or disappeared.'); }
      if (disposed || entries.get(id) !== expected || ['node', 'nodeDevice', 'nodeInode', 'deviceNumber', 'devicePath', 'vendor', 'product', 'serial'].some(key => actual[key] !== expected[key])) { entries.delete(id); throw Error('USBTMC endpoint changed or disappeared.'); }
      return expected;
    },
    dispose() { disposed = true; generation++; entries.clear(); }
  });
}

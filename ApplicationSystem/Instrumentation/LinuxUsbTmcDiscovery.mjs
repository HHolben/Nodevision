// Nodevision/ApplicationSystem/Instrumentation/LinuxUsbTmcDiscovery.mjs
// This read-only Linux discovery inspects sysfs and device metadata; it never opens a USB endpoint.

import { access, lstat, readFile, readdir, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';

async function attribute(path, name) {
  try { const text = (await readFile(join(path, name), 'utf8')).trim(); return text.length <= 256 && /^[\x20-\x7e]+$/.test(text) ? text : null; } catch { return null; }
}
const optionalText = value => value == null || (typeof value === 'string' && value.length > 0 && value.length <= 256 && /^[\x20-\x7e]+$/.test(value));
async function usbIdentity(path) {
  let current = await realpath(path);
  if (!current.startsWith('/sys/devices/')) throw Error('Unexpected USB sysfs path.');
  const devicePath = current;
  while (current.startsWith('/sys/devices/')) {
    const vendor = await attribute(current, 'idVendor'), product = await attribute(current, 'idProduct');
    if (vendor && product && /^[0-9a-f]{4}$/i.test(vendor) && /^[0-9a-f]{4}$/i.test(product)) return { devicePath, vendor: vendor.toLowerCase(), product: product.toLowerCase(), serial: await attribute(current, 'serial'), manufacturer: await attribute(current, 'manufacturer'), model: await attribute(current, 'product') };
    current = dirname(current);
  }
  throw Error('USB identity not available.');
}
async function observe(name) {
  if (!/^usbtmc(?:0|[1-9][0-9]{0,5})$/.test(name)) throw Error('Invalid USBTMC endpoint name.');
  const node = `/dev/${name}`, info = await lstat(node);
  if (!info.isCharacterDevice() || info.isSymbolicLink()) throw Error('USBTMC device node unavailable.');
  const usb = await usbIdentity(`/sys/class/usbmisc/${name}/device`);
  const interfaceNumber = await attribute(usb.devicePath, 'bInterfaceNumber');
  let driver = null;
  try { driver = (await realpath(join(usb.devicePath, 'driver'))).split('/').pop(); } catch { /* Driver observation unavailable. */ }
  if (driver && !/^[a-zA-Z0-9_-]{1,64}$/.test(driver)) driver = null;
  // Check permissions without opening the character device or communicating with it.
  let deviceAccess = 'unknown';
  try { await access(node, constants.R_OK | constants.W_OK); deviceAccess = 'accessible'; }
  catch (error) { if (error?.code === 'EACCES' || error?.code === 'EPERM') deviceAccess = 'permission-denied'; }
  return Object.freeze({ name, node, nodeDevice: info.dev, nodeInode: info.ino, deviceNumber: info.rdev, ...usb, interfaceNumber, driver, access: deviceAccess });
}
// An unbound USBTMC interface has no /dev/usbtmc node. Inspect descriptors only;
// the absence of a bound interface does not prove that any instrument is connected.
async function diagnoseInterfaces() {
  const root = '/sys/bus/usb/devices', names = await readdir(root);
  if (names.length > 4096) throw Error('USB interface inventory is too large.');
  let unbound = 0;
  for (const name of names.filter(value => /^[0-9]+-[0-9.]+:[0-9]+\.[0-9]+$/.test(value))) {
    const path = join(root, name);
    if ((await attribute(path, 'bInterfaceClass'))?.toLowerCase() !== 'fe' || (await attribute(path, 'bInterfaceSubClass'))?.toLowerCase() !== '03') continue;
    try { await realpath(join(path, 'driver')); }
    catch (error) {
      if (error?.code !== 'ENOENT') throw error;
      // The interface can disappear during refresh; do not misreport that as
      // a missing driver.
      try { await realpath(path); unbound++; } catch (missing) { if (missing?.code !== 'ENOENT') throw missing; }
    }
  }
  return { unbound };
}
export function createLinuxUsbTmcDiscovery({ list = async () => { try { return await readdir('/sys/class/usbmisc'); } catch (error) { if (error?.code === 'ENOENT') return []; throw error; } }, inspect = observe, diagnose = diagnoseInterfaces } = {}) {
  if (typeof list !== 'function' || typeof inspect !== 'function' || typeof diagnose !== 'function') throw TypeError('Invalid discovery backend.');
  let generation = 0, entries = new Map(), disposed = false;
  return Object.freeze({
    async refresh() {
      if (disposed) throw Error('USBTMC discovery disposed.');
      const current = ++generation; entries.clear();
      const names = await list(), next = new Map(), devices = [];
      if (!Array.isArray(names) || names.length > 4096) throw Error('Invalid USBTMC discovery result.');
      for (const name of names.filter(item => typeof item === 'string' && /^usbtmc(?:0|[1-9][0-9]{0,5})$/.test(item))) {
        let item; try { item = await inspect(name); } catch { continue; }
        if (!item || item.name !== name || item.node !== `/dev/${name}` || !/^[0-9a-f]{4}$/.test(item.vendor) || !/^[0-9a-f]{4}$/.test(item.product) || typeof item.devicePath !== 'string' || !item.devicePath.startsWith('/sys/devices/') || ![item.nodeDevice, item.nodeInode, item.deviceNumber].every(Number.isSafeInteger) || ![item.serial, item.manufacturer, item.model, item.interfaceNumber, item.driver].every(optionalText)) continue;
        const id = randomBytes(24).toString('hex'); next.set(id, Object.freeze({ ...item }));
        devices.push(Object.freeze({ id, vendor: item.vendor, product: item.product, serialPresent: Boolean(item.serial), manufacturer: item.manufacturer ?? null, model: item.model ?? null, interfaceNumber: item.interfaceNumber ?? null, driver: item.driver ?? null, access: ['accessible', 'permission-denied'].includes(item.access) ? item.access : 'unknown' }));
      }
      if (disposed || current !== generation) throw Error('USBTMC discovery superseded.');
      entries = next; return Object.freeze(devices);
    },
    async resolve(id) {
      if (disposed || !entries.has(id)) throw Error('USBTMC endpoint selection is stale.');
      const expected = entries.get(id); let actual;
      try { actual = await inspect(expected.name); } catch { entries.delete(id); throw Error('USBTMC endpoint changed or disappeared.'); }
      if (disposed || entries.get(id) !== expected || ['node', 'nodeDevice', 'nodeInode', 'deviceNumber', 'devicePath', 'vendor', 'product', 'serial', 'manufacturer', 'model', 'interfaceNumber', 'driver'].some(key => actual[key] !== expected[key])) { entries.delete(id); throw Error('USBTMC endpoint changed or disappeared.'); }
      return expected;
    },
    async diagnostics() {
      if (disposed) throw Error('USBTMC discovery disposed.');
      const result = await diagnose();
      if (!result || !Number.isSafeInteger(result.unbound) || result.unbound < 0 || result.unbound > 4096) throw Error('Invalid USBTMC driver diagnostic.');
      return Object.freeze({ unbound: result.unbound });
    },
    dispose() { disposed = true; generation++; entries.clear(); }
  });
}

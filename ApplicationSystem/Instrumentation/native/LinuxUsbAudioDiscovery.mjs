// Nodevision/ApplicationSystem/Instrumentation/native/LinuxUsbAudioDiscovery.mjs
// Inspect a configured USB capture endpoint without opening an audio device.
import { execFile } from 'node:child_process';
import { access, lstat, readFile, readdir, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { parseUsbAudioPolicy, selectUsbAudioEndpoint } from './UsbAudioBinding.mjs';

const execute = promisify(execFile);
async function attribute(path, name) {
  try {
    const value = (await readFile(join(path, name), 'utf8')).trim();
    return /^[\x20-\x7e]{1,256}$/.test(value) ? value : null;
  } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

export function restrictedAudioAcl(text) {
  if (typeof text !== 'string' || text.length > 8192) return false;
  const lines = text.split('\n').map(line => line.trim()).filter(Boolean);
  const required = ['user::rw-', 'group::rw-', 'other::---'];
  return required.every(line => lines.filter(item => item === line).length === 1) &&
    lines.every(line => required.includes(line) || line === 'mask::rw-') && lines.filter(line => line === 'mask::rw-').length <= 1;
}

export function matchingDeviceNumber(rdev, sysfsValue) {
  if (!Number.isSafeInteger(rdev) || rdev < 0 || !/^(?:0|[1-9][0-9]*):(?:0|[1-9][0-9]*)$/.test(sysfsValue || '')) return false;
  const value = BigInt(rdev), [major, minor] = sysfsValue.split(':').map(BigInt);
  return major === ((value >> 8n & 0xfffn) | (value >> 32n & 0xfffff000n)) && minor === ((value & 0xffn) | (value >> 12n & 0xffffff00n));
}

export function restrictedAudioGroup(groupLine, passwdText, groupId, protectedUid, ordinaryUid) {
  if (typeof groupLine !== 'string' || typeof passwdText !== 'string' || groupLine.length > 8192 || passwdText.length > 1024 * 1024) return false;
  const group = groupLine.trim().split(':');
  if (group.length !== 4 || group[0] !== 'nodevision-mic' || group[2] !== String(groupId)) return false;
  const accounts = passwdText.trim().split('\n').map(line => line.split(':'));
  if (accounts.some(entry => entry.length !== 7 || !/^\d+$/.test(entry[2]) || !/^\d+$/.test(entry[3]))) return false;
  const protectedAccounts = accounts.filter(entry => Number(entry[2]) === protectedUid);
  if (protectedAccounts.length !== 1 || accounts.some(entry => Number(entry[3]) === groupId && ![0, protectedUid].includes(Number(entry[2])))) return false;
  const members = group[3] ? group[3].split(',') : [];
  if (new Set(members).size !== members.length || members.some(name => name !== protectedAccounts[0][0])) return false;
  return !accounts.some(entry => Number(entry[2]) === ordinaryUid && (Number(entry[3]) === groupId || members.includes(entry[0])));
}

async function usbAncestors(path) {
  let current = await realpath(path), interfacePath = null, driver = null;
  if (!current.startsWith('/sys/devices/')) throw Error('Unexpected sound sysfs path.');
  while (current.startsWith('/sys/devices/')) {
    if (!interfacePath && await attribute(current, 'bInterfaceClass') === '01') {
      interfacePath = current;
      try { driver = basename(await realpath(join(current, 'driver'))); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    const vendor = await attribute(current, 'idVendor'), product = await attribute(current, 'idProduct');
    if (vendor && product && /^[0-9a-f]{4}$/i.test(vendor) && /^[0-9a-f]{4}$/i.test(product)) {
      const raw = await readFile(join(current, 'descriptors'));
      if (!raw.length || raw.length > 65536) throw Error('USB audio descriptors are unavailable or exceed the limit.');
      const bus = await attribute(current, 'busnum'), device = await attribute(current, 'devnum');
      if (!/^[1-9][0-9]{0,2}$/.test(bus || '') || !/^[1-9][0-9]{0,2}$/.test(device || '')) throw Error('USB audio bus identity is unavailable.');
      return { usbPath: current, interfacePath, driver, vendor: vendor.toLowerCase(), product: product.toLowerCase(), serial: await attribute(current, 'serial'),
        busNumber: Number(bus), usbDeviceNumber: Number(device), descriptorSha256: createHash('sha256').update(raw).digest('hex') };
    }
    current = dirname(current);
  }
  return null;
}

async function inspect(name, policy) {
  const match = /^pcmC(0|[1-9][0-9]{0,3})D(0|[1-9][0-9]?)c$/.exec(name);
  if (!match) throw Error('Invalid ALSA capture endpoint.');
  const cardIndex = Number(match[1]), device = Number(match[2]), node = `/dev/snd/${name}`;
  const usb = await usbAncestors(`/sys/class/sound/${name}`);
  if (!usb) return null;
  const cardId = await attribute(`/sys/class/sound/card${cardIndex}`, 'id');
  const base = { ...usb, cardId, cardIndex, device, node };
  if (usb.vendor !== policy.vendor || usb.product !== policy.product || usb.serial !== policy.serial) return base;
  let info, acl, controlInfo, controlAcl;
  try {
    info = await lstat(node);
    if (!info.isCharacterDevice() || info.isSymbolicLink()) throw Error('Capture node is not a character device.');
    if (!matchingDeviceNumber(info.rdev, await attribute(`/sys/class/sound/${name}`, 'dev'))) throw Error('Capture node does not match the kernel ALSA endpoint.');
    const controlNode = `/dev/snd/controlC${cardIndex}`, controlUsb = await usbAncestors(`/sys/class/sound/controlC${cardIndex}`);
    if (!controlUsb || controlUsb.usbPath !== usb.usbPath) throw Error('ALSA control node belongs to another device.');
    controlInfo = await lstat(controlNode);
    if (!controlInfo.isCharacterDevice() || controlInfo.isSymbolicLink()) throw Error('Control node is not a character device.');
    if (!matchingDeviceNumber(controlInfo.rdev, await attribute(`/sys/class/sound/controlC${cardIndex}`, 'dev'))) throw Error('Control node does not match the kernel ALSA endpoint.');
    const [captureAcl, cardAcl] = await Promise.all([node, controlNode].map(path => execute('/usr/bin/getfacl', ['-cpn', path], { env: { PATH: '/usr/bin:/bin', LANG: 'C' }, timeout: 3000, maxBuffer: 8192 })));
    acl = restrictedAudioAcl(captureAcl.stdout) ? 'restricted' : 'unrestricted';
    controlAcl = restrictedAudioAcl(cardAcl.stdout) ? 'restricted' : 'unrestricted';
  } catch { return { ...base, acl: 'unavailable' }; }
  return { ...base, nodeDevice: info.dev, nodeInode: info.ino, deviceNumber: info.rdev, nodeOwnerUid: info.uid,
    groupId: info.gid, mode: info.mode & 0o777, acl, controlNode: `/dev/snd/controlC${cardIndex}`, controlDevice: controlInfo.dev,
    controlInode: controlInfo.ino, controlNumber: controlInfo.rdev, controlOwnerUid: controlInfo.uid, controlGroupId: controlInfo.gid, controlMode: controlInfo.mode & 0o777, controlAcl };
}

async function memberships(policy, protectedUid, ordinaryUid) {
  if (process.getuid?.() !== protectedUid || !process.getgroups?.().includes(policy.groupId)) throw Error('Protected identity lacks the restricted audio group.');
  const options = { env: { PATH: '/usr/bin:/bin', LANG: 'C' }, timeout: 3000, maxBuffer: 1024 * 1024 };
  const [groups, group, passwd] = await Promise.all([execute('/usr/bin/id', ['-G', String(ordinaryUid)], options),
    execute('/usr/bin/getent', ['group', String(policy.groupId)], options), execute('/usr/bin/getent', ['passwd'], options)]);
  const stdout = groups.stdout;
  if (!/^\s*\d+(?:\s+\d+)*\s*$/.test(stdout) || stdout.trim().split(/\s+/).map(Number).includes(policy.groupId)) throw Error('Ordinary identity has restricted audio group access.');
  if (!restrictedAudioGroup(group.stdout, passwd.stdout, policy.groupId, protectedUid, ordinaryUid)) throw Error('Restricted audio group membership is not exclusive to the protected identity.');
}

export async function verifyNoOtherCaptureAccess(names, selectedNode, check = access) {
  for (const name of names) {
    const path = `/dev/snd/${name}`;
    if (path === selectedNode) continue;
    let readable = false;
    try { await check(path, constants.R_OK); readable = true; }
    catch (error) { if (!['EACCES', 'EPERM'].includes(error.code)) throw Error('A capture endpoint changed during access verification.'); }
    if (readable) throw Error('Protected identity can access another audio capture endpoint.');
  }
}

export function createLinuxUsbAudioDiscovery({ policy, protectedUid, ordinaryUid, list = () => readdir('/sys/class/sound'), inspectEndpoint = inspect, verifyMembership = memberships, verifyIsolation = verifyNoOtherCaptureAccess } = {}) {
  policy = parseUsbAudioPolicy(policy);
  if (![protectedUid, ordinaryUid].every(uid => Number.isSafeInteger(uid) && uid > 0) || protectedUid === ordinaryUid || typeof list !== 'function' || typeof inspectEndpoint !== 'function' || typeof verifyMembership !== 'function' || typeof verifyIsolation !== 'function') throw TypeError('Trusted USB audio discovery configuration is required.');
  return Object.freeze({ async observe() {
    await verifyMembership(policy, protectedUid, ordinaryUid);
    const names = await list();
    if (!Array.isArray(names) || names.length > 4096) throw Error('Sound device inventory is invalid.');
    const captures = names.filter(name => typeof name === 'string' && /^pcmC(?:0|[1-9][0-9]{0,3})D(?:0|[1-9][0-9]?)c$/.test(name));
    if (captures.length > 1024 || new Set(captures).size !== captures.length) throw Error('Sound device inventory is ambiguous.');
    const observations = (await Promise.all(captures.map(name => inspectEndpoint(name, policy)))).filter(Boolean);
    const selected = selectUsbAudioEndpoint(policy, observations);
    await verifyIsolation(captures, selected.node);
    return selected;
  } });
}

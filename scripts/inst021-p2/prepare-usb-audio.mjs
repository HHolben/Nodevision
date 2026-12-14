// Nodevision/scripts/inst021-p2/prepare-usb-audio.mjs
// Generate reviewable restricted USB audio configuration without changing the host.
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { parseUsbAudioPolicy, usbAudioAlsaConfig } from '../../ApplicationSystem/Instrumentation/native/UsbAudioBinding.mjs';
import { usbCaptureRule } from './audio-rule.mjs';

const [output, vendor, product, serial, cardId, deviceText, groupText] = process.argv.slice(2);
if (process.argv.length !== 9 || !isAbsolute(output || '') || resolve(output) !== output || !/^(?:0|[1-9][0-9]?)$/.test(deviceText || '') || !/^[1-9][0-9]{0,9}$/.test(groupText || '')) {
  throw Error('Usage: node prepare-usb-audio.mjs NEW_ABSOLUTE_DIRECTORY VENDOR PRODUCT SERIAL ALSA_CARD_ID CAPTURE_DEVICE GROUP_ID');
}
const policy = parseUsbAudioPolicy({ vendor, product, serial, cardId, device: Number(deviceText), groupId: Number(groupText) });
await mkdir(output, { mode: 0o700 });
try {
  await Promise.all([
    writeFile(join(output, 'usb-audio-policy.json'), `${JSON.stringify(policy, null, 2)}\n`, { flag: 'wx', mode: 0o600 }),
    writeFile(join(output, 'usb-audio-alsa.conf'), usbAudioAlsaConfig(policy), { flag: 'wx', mode: 0o600 }),
    writeFile(join(output, '70-nodevision-usb-audio.rules'), usbCaptureRule(policy), { flag: 'wx', mode: 0o600 })
  ]);
} catch (error) { await rm(output, { recursive: true, force: true }); throw error; }
console.log(JSON.stringify({ output, applied: false, files: ['usb-audio-policy.json', 'usb-audio-alsa.conf', '70-nodevision-usb-audio.rules'],
  next: 'Have an administrator independently review the identity, group membership, ACLs and SELinux before installation.' }));

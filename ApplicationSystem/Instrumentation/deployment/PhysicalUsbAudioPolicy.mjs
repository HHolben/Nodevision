// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalUsbAudioPolicy.mjs
// Verify the optional root-controlled USB audio policy and its exact ALSA configuration.
import { createHash } from 'node:crypto';
import { readRootControlledFile } from './PhysicalTrustedFiles.mjs';
import { parseUsbAudioPolicy, usbAudioAlsaConfig } from '../native/UsbAudioBinding.mjs';

const policyPath = '/etc/nodevision-instrumentation/usb-audio-policy.json';
const configPath = '/etc/nodevision-instrumentation/usb-audio-alsa.conf';
const digest = value => createHash('sha256').update(value).digest('hex');
export async function readPhysicalUsbAudioPolicy({ read = readRootControlledFile } = {}) {
  let bytes;
  try { bytes = await read(policyPath, 16384); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  let policy;
  try { policy = parseUsbAudioPolicy(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))); }
  catch { throw Error('The root-controlled USB audio policy is invalid.'); }
  const config = await read(configPath, 16384);
  if (!config.equals(Buffer.from(usbAudioAlsaConfig(policy)))) throw Error('The restricted USB ALSA configuration differs from the reviewed policy.');
  return Object.freeze({ policy, policyDigest: digest(bytes), configDigest: digest(config) });
}

export async function assertPhysicalUsbAudioPolicy(expected, options) {
  const current = await readPhysicalUsbAudioPolicy(options);
  if ((!expected) !== (!current) || (expected && (expected.policyDigest !== current.policyDigest || expected.configDigest !== current.configDigest))) throw Error('The USB audio policy or ALSA configuration changed.');
}

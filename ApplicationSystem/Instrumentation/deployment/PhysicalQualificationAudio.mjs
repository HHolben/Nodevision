// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalQualificationAudio.mjs
// Gate a hardware-free clocked audio endpoint to an explicitly marked QEMU guest.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat } from 'node:fs/promises';
import { promisify } from 'node:util';
import { readRootControlledFile } from './PhysicalTrustedFiles.mjs';

const execute = promisify(execFile), base = '/etc/nodevision-instrumentation';
const marker = 'inst021-p2-disposable-guest-v1\n';
export const qualificationAlsaConfig = 'pcm.nv_p2_clocked { type nvclock hint { show on description "Nodevision P2 clocked synthetic input" } }\n';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
async function absent(path) { try { await lstat(path); return false; } catch (error) { if (error.code === 'ENOENT') return true; throw error; } }
async function virtualization() {
  const result = await execute('/usr/bin/systemd-detect-virt', ['--vm'], { env: { PATH: '/usr/bin:/bin', LANG: 'C' }, timeout: 5000, maxBuffer: 1024 });
  return result.stdout.trim();
}
export async function readQualificationAudio({ read = readRootControlledFile, noDevice = absent, vm = virtualization } = {}) {
  let policyBytes;
  try { policyBytes = await read(`${base}/p2-clocked-audio.json`, 4096); } catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  let policy;
  try { policy = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(policyBytes)); } catch { throw Error('Qualification audio policy is invalid.'); }
  if (!policy || Object.keys(policy).sort().join(',') !== 'pluginSha256,version' || policy.version !== 1 || !/^[a-f0-9]{64}$/.test(policy.pluginSha256 || '')) throw Error('Qualification audio policy is malformed.');
  if (!(await read(`${base}/p2-disposable-guest`, 4096)).equals(Buffer.from(marker)) || !['qemu', 'kvm'].includes(await vm()) || !await noDevice('/dev/snd') || !await noDevice('/dev/dsp')) throw Error('Clocked qualification audio requires the marked hardware-free QEMU guest.');
  const config = await read(`${base}/p2-clocked-alsa.conf`, 4096);
  const plugin = await read('/opt/nodevision-instrumentation/p2-audio/libasound_module_pcm_nvclock.so', 1024 * 1024);
  if (!config.equals(Buffer.from(qualificationAlsaConfig)) || sha(plugin) !== policy.pluginSha256) throw Error('Clocked qualification audio files differ from their reviewed policy.');
  return Object.freeze({ policyDigest: sha(policyBytes), configDigest: sha(config), pluginDigest: sha(plugin) });
}
export async function assertQualificationAudio(expected, options) {
  const current = await readQualificationAudio(options);
  if ((!expected) !== (!current) || (expected && ['policyDigest', 'configDigest', 'pluginDigest'].some(key => expected[key] !== current[key]))) throw Error('Clocked qualification audio configuration changed.');
}

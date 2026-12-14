// Nodevision/ApplicationSystem/Instrumentation/deployment/PhysicalQualificationAudio.test.mjs
// Test the guest-only synthetic audio gate using controlled fixtures.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { assertQualificationAudio, qualificationAlsaConfig, readQualificationAudio } from './PhysicalQualificationAudio.mjs';

test('clocked audio requires an explicit marker, VM, no audio devices and matching files', async () => {
  const plugin = Buffer.from('qualification fixture'), hash = createHash('sha256').update(plugin).digest('hex');
  const files = new Map(), read = async path => { if (!files.has(path)) throw Object.assign(Error('missing'), { code: 'ENOENT', path }); return files.get(path); };
  let vm = 'qemu', noDevice = true;
  const options = { read, vm: async () => vm, noDevice: async () => noDevice };
  assert.equal(await readQualificationAudio(options), null);
  files.set('/etc/nodevision-instrumentation/p2-clocked-audio.json', Buffer.from(JSON.stringify({ version: 1, pluginSha256: hash })));
  files.set('/etc/nodevision-instrumentation/p2-disposable-guest', Buffer.from('inst021-p2-disposable-guest-v1\n'));
  files.set('/etc/nodevision-instrumentation/p2-clocked-alsa.conf', Buffer.from(qualificationAlsaConfig));
  files.set('/opt/nodevision-instrumentation/p2-audio/libasound_module_pcm_nvclock.so', plugin);
  const expected = await readQualificationAudio(options); await assertQualificationAudio(expected, options);
  noDevice = false; await assert.rejects(readQualificationAudio(options), /hardware-free/); noDevice = true;
  vm = 'none'; await assert.rejects(readQualificationAudio(options), /hardware-free/); vm = 'qemu';
  const pluginPath = '/opt/nodevision-instrumentation/p2-audio/libasound_module_pcm_nvclock.so';
  files.delete(pluginPath);
  await assert.rejects(readQualificationAudio(options), error => error.code === 'ENOENT' && error.path === pluginPath);
  files.set('/opt/nodevision-instrumentation/p2-audio/libasound_module_pcm_nvclock.so', Buffer.from('changed'));
  await assert.rejects(assertQualificationAudio(expected, options), /differ/);
});

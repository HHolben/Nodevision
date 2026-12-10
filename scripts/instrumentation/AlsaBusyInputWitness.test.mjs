import test from 'node:test';
import assert from 'node:assert/strict';
import { pinAlsaBusyInput } from './AlsaBusyInputWitness.mjs';

const selected = { host_api: 'ALSA', name: 'HDA Intel: Generic Analog (hw:0,0)' };
function fixture() {
  let node = { dev: 1, ino: 2, rdev: 3, isCharacterDevice: () => true };
  let sys = { dev: 4, ino: 5 }, target = '/sys/devices/card0/pcmC0D0c', fd = node;
  const fs = {
    async realpath() { if (!target) throw Error('removed'); return target; },
    async readdir() { return ['0', '7']; },
    async stat(path) {
      if (path === '/dev/snd/pcmC0D0c') return node;
      if (path === '/sys/class/sound/pcmC0D0c') return sys;
      if (path.endsWith('/7') && fd) return fd;
      throw Error('closed');
    }
  };
  return { fs, removeFd() { fd = null; }, replaceNode() { node = { ...node, ino: 200 }; }, replaceSys() { sys = { ...sys, ino: 500 }; }, removeSys() { target = null; } };
}
const worker = () => ({ pid: 1234, exitCode: null, signalCode: null, killed: false });

test('busy witness requires the pinned device and a live worker holding its exact fd', async () => {
  const f = fixture(), witness = await pinAlsaBusyInput(selected, f.fs);
  assert.equal(await witness.verify(worker()), true);
  assert.equal(await witness.verify({ ...worker(), exitCode: 0 }), false);
  assert.equal(await witness.verify({ ...worker(), killed: true }), false);
  f.removeFd(); assert.equal(await witness.verify(worker()), false);
});

test('device removal or replacement invalidates a busy witness', async () => {
  for (const change of ['replaceNode', 'replaceSys', 'removeSys']) {
    const f = fixture(), witness = await pinAlsaBusyInput(selected, f.fs); f[change]();
    assert.equal(await witness.verify(worker()), false);
  }
});

test('only an explicitly identified ALSA hw capture endpoint can be pinned', async () => {
  const f = fixture();
  assert.equal(await pinAlsaBusyInput({ ...selected, host_api: 'PulseAudio' }, f.fs), null);
  assert.equal(await pinAlsaBusyInput({ ...selected, name: 'default' }, f.fs), null);
  f.removeSys(); assert.equal(await pinAlsaBusyInput(selected, f.fs), null);
});

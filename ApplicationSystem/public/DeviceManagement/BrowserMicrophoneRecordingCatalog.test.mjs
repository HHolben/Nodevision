// Nodevision/ApplicationSystem/public/DeviceManagement/BrowserMicrophoneRecordingCatalog.test.mjs
// This module verifies microphone catalog updates using mocked browser devices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserMicrophoneRecordingCatalog } from './BrowserMicrophoneRecordingCatalog.mjs';
import { endpoint, mediaFixture } from './DiscoveryFixtures.mjs';
import { createRecordingSourceSelection } from '../PanelInstances/Common/Waveform/Wav/RecordingSourceSelection.mjs';

test('passive refresh lists only input endpoints and never opens a microphone', async () => {
  const fake = mediaFixture(); let captures = 0;
  fake.media.getUserMedia = async () => { captures++; throw Error('capture must not be called'); };
  fake.set([endpoint('audioinput', 'mic', 'Built-in microphone'), endpoint('audiooutput', 'speaker', 'Speaker')]);
  const discovery = createBrowserMicrophoneRecordingCatalog(fake.environment);
  try {
    assert.deepEqual(discovery.catalog.list(), []); await discovery.refresh();
    const devices = discovery.catalog.list(); assert.equal(devices.length, 1); assert.equal(devices[0].name, 'Built-in microphone');
    assert.equal(devices[0].availability, 'needs-enrollment'); assert.equal(captures, 0);
    fake.set([]); await discovery.refresh(); assert.deepEqual(discovery.catalog.list(), []);
  } finally { discovery.dispose(); }
});

test('unlabeled and duplicate inputs remain selectable without capture or an acquisition service', async () => {
  const fake = mediaFixture(); let captures = 0;
  fake.media.getUserMedia = () => { captures++; throw Error('unexpected capture'); };
  fake.set([endpoint('audioinput', '', ''), endpoint('audioinput', '', ''), endpoint('audioinput', 'specific', ''), endpoint('audiooutput', 'speaker', 'Speaker'), endpoint('audioinput', 'monitor', 'Monitor of Speakers')]);
  const discovery = createBrowserMicrophoneRecordingCatalog(fake.environment), selection = createRecordingSourceSelection({ catalog: discovery.catalog });
  try {
    await discovery.refresh(); const inputs = discovery.catalog.list();
    assert.equal(inputs.length, 2); assert.ok(inputs.every(item => item.name === 'Microphone (name unavailable)'));
    selection.select(inputs[1].id); const selected = selection.snapshot(); assert.equal(selected.source, inputs[1].id); assert.deepEqual(selected.channels, []);
    fake.set([endpoint('audioinput', '', ''), endpoint('audioinput', 'specific', 'Laptop microphone')]); await discovery.refresh();
    assert.equal(selection.snapshot().instanceId, selected.instanceId); assert.equal(discovery.catalog.list().find(item => item.id === selected.source).name, 'Laptop microphone');
    fake.set([endpoint('audioinput', '', '')]); await discovery.refresh(); assert.equal(selection.snapshot().source, null);
    assert.equal(discovery.catalog.list().length, 1, 'a formerly visible microphone is not presented as still observed when the browser hides it');
    fake.set([endpoint('audioinput', '', ''), endpoint('audioinput', 'specific', 'Laptop microphone')]); await discovery.refresh(); assert.equal(selection.snapshot().source, null);
    assert.equal(captures, 0);
  } finally { selection.dispose(); discovery.dispose(); }
});

test('permission denial hides stale inputs and invalidates the selection', async () => {
  const fake = mediaFixture(); fake.set([endpoint('audioinput', 'mic', 'Microphone')]);
  const discovery = createBrowserMicrophoneRecordingCatalog(fake.environment), selection = createRecordingSourceSelection({ catalog: discovery.catalog });
  try {
    await discovery.refresh(); selection.select(discovery.catalog.list()[0].id);
    fake.media.enumerateDevices = async () => { const error = Error('denied'); error.name = 'NotAllowedError'; throw error; };
    assert.equal((await discovery.refresh()).status, 'permission-denied');
    assert.deepEqual(discovery.catalog.list(), []); assert.equal(selection.snapshot().source, null);
  } finally { selection.dispose(); discovery.dispose(); }
});

test('device changes remove a formerly visible input even when an anonymous input remains', async () => {
  const fake = mediaFixture(); fake.set([endpoint('audioinput', 'one', 'Microphone'), endpoint('audioinput', 'two', 'Microphone')]);
  const discovery = createBrowserMicrophoneRecordingCatalog(fake.environment), selection = createRecordingSourceSelection({ catalog: discovery.catalog });
  try {
    await discovery.refresh(); const inputs = discovery.catalog.list(); assert.equal(inputs.length, 2); assert.notEqual(inputs[0].id, inputs[1].id);
    selection.select(inputs[0].id); fake.set([endpoint('audioinput', '', '')]); fake.change();
    for (let i = 0; i < 100 && selection.snapshot().source; i++) await new Promise(resolve => setTimeout(resolve, 5));
    assert.equal(selection.snapshot().source, null); assert.equal(discovery.catalog.list().length, 1);
  } finally { selection.dispose(); discovery.dispose(); }
});

test('device-change notifications reconcile arrivals and removals without capture', async () => {
  const fake = mediaFixture(); let captures = 0; fake.media.getUserMedia = () => { captures++; throw Error('unexpected capture'); };
  const discovery = createBrowserMicrophoneRecordingCatalog(fake.environment);
  const wait = async predicate => { for (let i = 0; i < 100; i++) { if (predicate()) return; await new Promise(resolve => setTimeout(resolve, 5)); } throw Error('Media inventory did not update.'); };
  try {
    await discovery.refresh(); fake.set([endpoint('audioinput', 'hidden', '')]); fake.change();
    await wait(() => discovery.catalog.list().length === 1); assert.equal(discovery.catalog.list()[0].name, 'Microphone (name unavailable)');
    fake.set([]); fake.change(); await wait(() => discovery.catalog.list().length === 0); assert.equal(captures, 0);
  } finally { discovery.dispose(); }
  assert.equal(fake.listening, false);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserAudioOutputs } from './BrowserAudioOutputs.mjs';
import { mediaFixture, endpoint } from './DiscoveryFixtures.mjs';

test('DMS audio output catalog preserves selection, binds only a discovered endpoint and stops on stale binding', async () => {
  const fake = mediaFixture(); fake.environment.HTMLMediaElement.prototype.setSinkId = async function(id) { this.sink = id; };
  fake.set([endpoint('audiooutput', 'default', 'Default'), endpoint('audiooutput', 'speaker-id', 'Speaker'), endpoint('audioinput', 'mic', 'Microphone')]);
  const catalog = createBrowserAudioOutputs(fake.environment), audio = { async setSinkId(id) { this.sink = id; }, pause() { this.paused = true; } };
  try {
    assert.equal(catalog.selectionSupported, true); await catalog.refresh();
    const choices = catalog.list(); assert.equal(choices.length, 1); assert.equal(choices[0].name, 'Speaker');
    await catalog.setSink(audio, choices[0].id); assert.equal(audio.sink, 'speaker-id');
    await catalog.refresh(); assert.equal(catalog.list()[0].id, choices[0].id);
    fake.set([endpoint('audiooutput', 'default', 'Default')]); await catalog.refresh();
    await assert.rejects(catalog.setSink(audio, choices[0].id), /no longer available/);
    await catalog.setSink(audio, ''); assert.equal(audio.sink, '');
    assert.equal(fake.calls, 3);
  } finally { catalog.dispose(); }
});

test('audio output chooser requires a direct active user action and makes no capture request', async () => {
  const fake = mediaFixture(); fake.environment.navigator.userActivation = { isActive:true }; let chooserCalls = 0;
  fake.media.selectAudioOutput = () => { chooserCalls++; return Promise.resolve({deviceId:'chosen'}); };
  const catalog = createBrowserAudioOutputs(fake.environment);
  try { await assert.rejects(catalog.authorize({isTrusted:false}), /directly/); assert.equal(chooserCalls, 0); await catalog.authorize({isTrusted:true}); assert.equal(chooserCalls, 1); }
  finally { catalog.dispose(); }
});

test('a device disappearing during sink selection is paused and rejected', async () => {
  const fake = mediaFixture(); fake.set([endpoint('audiooutput','speaker','Speaker')]);
  const catalog = createBrowserAudioOutputs(fake.environment); let finish;
  const audio = { paused:false, setSinkId() { return new Promise(resolve => { finish = resolve; }); }, pause() { this.paused = true; } };
  try {
    await catalog.refresh(); const id = catalog.list()[0].id, pending = catalog.setSink(audio,id);
    fake.set([]); await catalog.refresh(); finish();
    await assert.rejects(pending,/output changed/); assert.equal(audio.paused,true);
  } finally { catalog.dispose(); }
});

test('a workspace permissions policy can prevent explicit output selection without disabling discovery', async () => {
  const fake = mediaFixture(); fake.environment.HTMLMediaElement.prototype.setSinkId = async () => {};
  fake.environment.document = { permissionsPolicy: { allowsFeature: name => name !== 'speaker-selection' } };
  const catalog = createBrowserAudioOutputs(fake.environment);
  try { assert.equal(catalog.selectionSupported, false); assert.equal(catalog.authorizationSupported, false); await catalog.refresh(); }
  finally { catalog.dispose(); }
});

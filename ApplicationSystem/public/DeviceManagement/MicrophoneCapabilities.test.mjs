// Nodevision/ApplicationSystem/public/DeviceManagement/MicrophoneCapabilities.test.mjs
// Verify capability hints contain no browser endpoint identifiers or malformed settings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { microphoneCapabilities } from './MicrophoneCapabilities.mjs';
import { showMicrophoneConfiguration } from '../../Instrumentation/client/MicrophoneConfigurationView.mjs';

test('only valid, non-identifying microphone capabilities are retained', () => {
  const capabilities = microphoneCapabilities({ getCapabilities: () => ({ deviceId:'secret', groupId:'secret-group', channelCount:{min:1,max:2}, sampleRate:{min:8000,max:48000}, echoCancellation:[true,false,true], noiseSuppression:['yes'], autoGainControl:[false] }) });
  assert.deepEqual(capabilities, {channelCount:{min:1,max:2},sampleRate:{min:8000,max:48000},echoCancellation:[true,false],autoGainControl:[false]});
  assert.equal(JSON.stringify(capabilities).includes('secret'), false);
  assert.deepEqual(microphoneCapabilities({getCapabilities(){throw Error('unavailable');}}), {});
  assert.deepEqual(microphoneCapabilities({getCapabilities:()=>({channelCount:{min:2,max:1},sampleRate:{min:0,max:Infinity}})}), {});
});

test('reported hints distinguish actual settings, context and unknown values', () => {
  const element = {};
  showMicrophoneConfiguration(element, {mediaSettings:{channelCount:2,sampleRate:44100,echoCancellation:false},mediaCapabilities:{channelCount:{min:1,max:2}},contextSampleRate:48000});
  assert.match(element.textContent, /2 channel\(s\), 44100 Hz/);
  assert.match(element.textContent, /AudioContext: 48000 Hz/);
  assert.match(element.textContent, /worklet input: not received/);
  assert.match(element.textContent, /channels 1–2, rate unreported/);
  assert.match(element.textContent, /echo false, noise unreported/);
  assert.match(element.textContent, /hints, not guarantees/);
  showMicrophoneConfiguration(element, null); assert.match(element.textContent, /only after an approved browser request/);
});

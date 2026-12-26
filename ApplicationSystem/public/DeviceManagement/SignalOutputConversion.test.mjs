import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareSignalOutput } from './SignalOutputConversion.mjs';
import { createSimulatedArbitraryOutput, simulatedArbitraryCapabilities as capabilities } from './SimulatedArbitraryOutput.mjs';
import { validateOutputCapabilities, instrumentOutputOperations } from './SignalOutputDeviceContract.mjs';
import { encodeAfg3102Waveform, decodeAfg3102Waveform } from '../Instrumentation/TekAfg3102Waveform.mjs';

test('reviewed conversion retains source and reports voltage, timing, quantization and explicit resampling', () => {
  assert.ok(instrumentOutputOperations.includes('upload') && instrumentOutputOperations.includes('disable-output'));
  assert.throws(() => validateOutputCapabilities({ ...capabilities, minVoltage: 6 }));
  const samples = new Float32Array([-1, 0, 1, 0]), original = [...samples];
  const p = prepareSignalOutput({ samples, sourceRate: 4, sampleRate: 4, vpp: 2, offset: .5, capabilities });
  assert.deepEqual([...p.values], [-.5, .5, 1.5, .5]); assert.deepEqual([...samples], original);
  assert.equal(p.min, -.5); assert.equal(p.max, 1.5); assert.equal(p.duration, 1); assert.equal(p.repetitionHz, 1);
  assert.ok(Math.abs(p.quantized[0] - p.values[0]) <= p.quantizationStep / 2 + 1e-12);
  assert.throws(() => prepareSignalOutput({ samples, sourceRate: 4, sampleRate: 8, vpp: 2, capabilities }), /explicit resampling/);
  assert.equal(prepareSignalOutput({ samples, sourceRate:4, sampleRate:8, vpp:2, allowResample:true, capabilities }).samples, 8);
  assert.throws(() => prepareSignalOutput({ samples, sourceRate:4, vpp:10, offset:1, capabilities }), /voltage exceeds/);
  const calibrated = prepareSignalOutput({ samples:new Float64Array([-2,.5,3]), sourceRate:3, sourceUnit:'V', voltageScale:.5, offset:1, capabilities });
  assert.deepEqual([...calibrated.values],[0,1.25,2.5]); assert.equal(calibrated.sourceUnit,'V');
});

test('downsampling attenuates content above the new Nyquist frequency without changing the source', () => {
  const source = Float64Array.from({ length: 4096 }, (_, i) => .8 * Math.sin(2 * Math.PI * .4 * i));
  const copy = source.slice();
  const result = prepareSignalOutput({ samples:source, sourceRate: 48000, sampleRate: 12000, vpp:2, allowResample:true, capabilities });
  const interior = result.values.slice(50, -50);
  const rms = Math.sqrt(interior.reduce((sum, value) => sum + value * value, 0) / interior.length);
  assert.ok(rms < .01, `alias RMS ${rms}`);
  assert.deepEqual(source, copy);
});

test('a source larger than AFG3102 edit memory requires and supports explicit filtered conversion', () => {
  const source=Float64Array.from({length:262144},(_,i)=>.3*Math.sin(2*Math.PI*i/512)), original=source.slice();
  const afg={minSampleRate:.001,maxSampleRate:1e9,minVoltage:-10,maxVoltage:10,maxVpp:20,maxSamples:131072,bits:14};
  assert.throws(()=>prepareSignalOutput({samples:source,sourceRate:48000,vpp:2,capabilities:afg}),/memory/);
  assert.throws(()=>prepareSignalOutput({samples:source,sourceRate:48000,sampleRate:24000,vpp:2,capabilities:afg}),/explicit resampling/);
  const result=prepareSignalOutput({samples:source,sourceRate:48000,sampleRate:24000,vpp:2,allowResample:true,capabilities:afg});
  const decoded=decodeAfg3102Waveform(encodeAfg3102Waveform(result.values));
  assert.equal(decoded.length,131072);assert.equal(result.duration,source.length/48000);
  for(let i=0;i<decoded.length;i+=997)assert.ok(Math.abs(decoded[i]-result.values[i])<=1/16382+1e-12);
  assert.deepEqual(source,original);
});

test('simulated DMS output uploads disabled and requires separate enable; shutdown is verified', () => {
  const generator = createSimulatedArbitraryOutput();
  try {
    const p = prepareSignalOutput({ samples:new Float32Array([0,1,-1,0]), sourceRate:48000, vpp:2, capabilities });
    assert.throws(() => generator.enableApproved(), /Configure/);
    generator.configureApproved(p); assert.equal(generator.state, 'configured'); assert.equal(generator.enabled, false);
    generator.enableApproved(); assert.equal(generator.state, 'enabled'); assert.equal(generator.enabled, true);
    assert.throws(() => generator.configureApproved(p), /Cannot configure/);
    generator.disable(); assert.equal(generator.state, 'disabled'); assert.equal(generator.enabled, false);
  } finally { generator.dispose(); }
});

test('simulated failures and disconnection need a fresh reviewed configuration after reconnection', async () => {
  const generator = createSimulatedArbitraryOutput({ maxSamples: 4 });
  try {
    const p = prepareSignalOutput({ samples:new Float32Array([0,1,-1,0]), sourceRate:48000, vpp:2, capabilities:generator.capabilities });
    assert.throws(() => prepareSignalOutput({ samples:new Float32Array(5), sourceRate:48000, vpp:1, capabilities:generator.capabilities }), /memory/);
    generator.failNext('upload'); assert.throws(() => generator.configureApproved(p), /communication failure/); assert.equal(generator.enabled, false);
    generator.configureApproved(p); generator.enableApproved(); const previous = generator.runtimeId;
    generator.disconnect(); await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(generator.state, 'disconnected'); assert.equal(generator.enabled, false);
    generator.reconnect(); assert.notEqual(generator.runtimeId, previous); assert.throws(() => generator.enableApproved(), /Configure/);
    generator.configureApproved(p); generator.enableApproved(); generator.disable();
  } finally { generator.dispose(); }
});

test('a failed simulated shutdown is not reported as confirmed', () => {
  const generator = createSimulatedArbitraryOutput();
  try {
    const p = prepareSignalOutput({ samples:new Float32Array([0,.5]), sourceRate:48000, vpp:1, capabilities });
    generator.configureApproved(p); generator.enableApproved(); generator.failNext('disable');
    assert.throws(() => generator.disable(), /shutdown could not be verified/);
    assert.equal(generator.state, 'faulted'); assert.equal(generator.enabled, true);
  } finally { generator.dispose(); }
});

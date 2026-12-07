// Nodevision/ApplicationSystem/Instrumentation/client/FunctionGeneratorPanel.mjs
// This panel reviews configuration and output enable separately for a simulated generator.

import { createSimulatedFunctionGenerator } from '../SimulatedFunctionGenerator.mjs';
import { createVirtualInstrumentConnection } from '../VirtualInstrumentConnection.mjs';
import { createGeneratorAmplitudeEndpoint } from './GeneratorAmplitudeEndpoint.mjs';

export function createFunctionGeneratorPanel(service, document) {
  const el = id => document.getElementById(id), admin = service.trusted.permissionAdmin, generator = createSimulatedFunctionGenerator();
  const owner = admin.createSession('Protected function generator'), principal = admin.createPrincipal(owner, 'Simulated function generator panel');
  const providerId = 'instrument.virtual-generator', adapterId = 'simulated-output';
  const provider = service.trusted.registryAdmin.registerProvider({ id: providerId, name: 'Simulated generator', interfaceVersion: '1.0', origins: ['simulated'], transports: [], implementationTypes: [], operations: [], discovery: 'none' });
  provider.registerAdapter({ id: adapterId, name: 'Simulated voltage output', interfaceVersion: '1.0' });
  const identity = { providerId, runtimeId: 'virtual-generator' }, capability = 'generation.sampled-signal';
  const descriptor = { schemaVersion: '1.0', identity, name: 'Simulated function generator', origin: 'simulated', classifications: ['device.measurement.function-generator'], capabilities: [], channels: [{ id: 'out1', direction: 'output', unit: 'V', representation: { kind: 'sampled-signal' }, capabilities: [{ id: capability, support: 'adapter' }] }] };
  const state = { schemaVersion: '1.0', ...identity, revision: 1, observedAt: Date.now(), availability: 'available', connection: 'connected', operation: 'ready', authorization: 'unknown', capabilities: [{ id: capability, status: 'available' }], channels: [{ id: 'out1', availability: 'available' }] };
  const registered = provider.registerDevice(adapterId, descriptor, state), channelId = registered.channels.out1;
  let output = service.trusted.openSampledSignalOutputSession({ principal, runtimeId: registered.runtimeId, channelId, adapter: generator });
  let pending, destination, disposed = false, enableRule;
  const connections = new Map();
  const stateTimer = setInterval(() => { el('generator-state').textContent = `Session: ${output.state}${output.reason ? ` · ${output.reason}` : ''}`; }, 200);
  const status = message => { if (!disposed) el('generator-status').textContent = message; };
  const run = callback => event => { try { callback(event); } catch (error) { status(error.message || 'Generator operation failed.'); } };
  const operation = name => ({ target: 'device', runtimeId: registered.runtimeId, channelId, capability, operation: name, accessMode: 'write' });
  function config() { return { channelId, waveform: el('generator-waveform').value, frequencyHz: Number(el('generator-frequency').value), amplitude: Number(el('generator-amplitude').value), amplitudeRepresentation: el('generator-amplitude-kind').value, offsetVolts: Number(el('generator-offset').value), phaseDegrees: Number(el('generator-phase').value), dutyCycle: Number(el('generator-duty').value) / 100, load: 'ideal-high-impedance' }; }
  function preview() {
    const canvas = el('generator-preview'), context = canvas.getContext('2d');
    context.clearRect(0, 0, canvas.width, canvas.height);
    try {
      const value = config(); generator.validate(value, channelId);
      const duration = value.frequencyHz > 0 ? 2 / value.frequencyHz : 1;
      const span = Math.max(.1, Math.abs(value.offsetVolts) + value.amplitude * 1.5), middle = canvas.height / 2;
      context.strokeStyle = '#176082'; context.beginPath();
      for (let x = 0; x < canvas.width; x++) {
        const y = middle - generator.preview(value, channelId, x / (canvas.width - 1) * duration) / span * middle;
        if (x === 0) context.moveTo(x, y); else context.lineTo(x, y);
      }
      context.stroke(); el('generator-preview-info').textContent = `Preview only · ${duration.toPrecision(4)} s · ±${span.toPrecision(4)} V`;
    } catch { el('generator-preview-info').textContent = 'Preview unavailable for this configuration.'; }
  }
  const amplitudeEndpoint = createGeneratorAmplitudeEndpoint({ service, principal, owner, runtimeId: registered.runtimeId, channelId, getOutput: () => output, isDisposed: () => disposed,
    onChanged(actual) { el('generator-amplitude').value = String(actual.amplitude); el('generator-actual').textContent = `Configured: ${actual.waveform} · ${actual.frequencyHz} Hz · ${actual.amplitude} V ${actual.amplitudeRepresentation} · ${actual.offsetVolts} V offset`; preview(); status('Simulated amplitude updated through reviewed virtual connection.'); } });
  for (const id of ['generator-waveform', 'generator-frequency', 'generator-amplitude', 'generator-amplitude-kind', 'generator-offset', 'generator-phase', 'generator-duty']) el(id).addEventListener('input', preview);
  preview();
  function request(name, value) {
    if (pending) throw Error('Finish the pending output review.');
    const id = service.consumer.permissions.request(principal, operation(name), { duration: name === 'enable-output' ? 'session' : 'once' });
    pending = { id, name, value };
    el('generator-review-details').textContent = name === 'configuration' ? `Configure simulated OUT1: ${value.waveform}, ${value.frequencyHz} Hz, ${value.amplitude} V ${value.amplitudeRepresentation}, ${value.offsetVolts} V offset. This does not enable output.` : 'Enable simulated OUT1 for this window session. No physical output or speaker is connected.';
    el('generator-review').showModal(); status('Awaiting explicit simulated output review.');
  }
  el('generator-configure').addEventListener('click', run(() => { const value = config(); generator.validate(value, channelId); request('configuration', value); }));
  el('generator-enable').addEventListener('click', run(() => { if (!output.configuration || !['configured', 'disabled'].includes(output.state)) throw Error('Configure the generator before enabling output.'); request('enable-output'); }));
  el('generator-approve').addEventListener('click', run(event => {
    if (!event.isTrusted || !pending) throw Error('Approval requires a direct user action.');
    const current = pending; pending = undefined;
    const decision = admin.decide(current.id, 'granted');
    if (decision.status !== 'granted') throw Error('Output review failed.');
    try {
      if (current.name === 'configuration') { const actual = output.configure(current.value); el('generator-actual').textContent = `Configured: ${actual.waveform} · ${actual.frequencyHz} Hz · ${actual.amplitude} V ${actual.amplitudeRepresentation} · ${actual.offsetVolts} V offset`; status('Configured; simulated output is disabled.'); }
      else { enableRule = decision.ruleId; output.enable(); status('Simulated output enabled.'); }
    } catch (error) { admin.revoke(decision.ruleId); throw error; }
    finally { el('generator-review').close(); }
  }));
  el('generator-deny').addEventListener('click', run(event => {
    if (!event.isTrusted || !pending) throw Error('Denial requires a direct user action.');
    admin.cancelRequest(pending.id); pending = undefined; el('generator-review').close(); status('Output review cancelled.');
  }));
  el('generator-review').addEventListener('close', () => { if (pending) { admin.cancelRequest(pending.id); pending = undefined; status('Output review cancelled.'); } });
  el('generator-disable').addEventListener('click', run(() => { output.disable(); status('Simulated output disabled.'); }));
  function describeConnections() {
    const permission = service.consumer.permissions.evaluate(principal, operation('enable-output')).status;
    el('generator-connection').textContent = connections.size ? [...connections].map(([id, connection]) => `Simulated OUT1 → scope ${id.toUpperCase()} · sampled signal · V to V · permission ${permission} · ${connection.connected ? 'connected' : 'disconnected'} · owned by Protected function generator session`).join(' · ') : 'Virtual output disconnected.';
  }
  const unwatchPermissions = admin.subscribe(() => { queueMicrotask(() => { if (!disposed) describeConnections(); }); });
  function disconnectAll() { for (const connection of connections.values()) connection.disconnect(); connections.clear(); describeConnections(); }
  el('generator-revoke').addEventListener('click', run(event => { if (!event.isTrusted) throw Error('Revocation requires a direct user action.'); if (enableRule) admin.revoke(enableRule); disconnectAll(); status('Simulated output authorization revoked.'); }));
  el('generator-connect').addEventListener('click', run(() => {
    const target = el('generator-destination').value;
    if (!destination?.channels?.[target]) throw Error('Simulated scope destination unavailable.');
    if (connections.has(target)) throw Error('The selected scope input already has a connection.');
    connections.set(target, createVirtualInstrumentConnection({ source: generator, sourceDevice: registered.runtimeId, sourceChannel: channelId, destinationDevice: destination.runtimeId, destinationChannel: destination.channels[target], owner, authorized: () => service.consumer.permissions.evaluate(principal, operation('enable-output')).status === 'granted' })); describeConnections();
  }));
  el('generator-disconnect').addEventListener('click', run(() => { const target = el('generator-destination').value; connections.get(target)?.disconnect(); connections.delete(target); describeConnections(); }));
  return Object.freeze({ amplitudeEndpoint, setDestination(value) { destination = value; }, getConnection(channel) { const connection = connections.get(channel); if (!connection?.connected) throw Error(`Connect the simulated generator to scope ${channel.toUpperCase()} first.`); return connection; },
    dispose() { if (disposed) return; clearInterval(stateTimer); if (pending) admin.cancelRequest(pending.id); unwatchPermissions(); disconnectAll(); output.dispose(); generator.dispose(); admin.disposePrincipal(principal); admin.disposeSession(owner); provider.deregister(); disposed = true; } });
}

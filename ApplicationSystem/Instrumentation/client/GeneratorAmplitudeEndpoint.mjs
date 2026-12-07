// Nodevision/ApplicationSystem/Instrumentation/client/GeneratorAmplitudeEndpoint.mjs
// A reviewed virtual route changes only the simulated generator's bounded amplitude configuration.
export function createGeneratorAmplitudeEndpoint({ service, principal, owner, runtimeId, channelId, getOutput, isDisposed, onChanged }) {
  const scope = { target: 'device', runtimeId, channelId, capability: 'generation.sampled-signal', operation: 'configuration', accessMode: 'write' };
  const allowed = () => service.consumer.permissions.evaluate(principal, scope).status === 'granted';
  const destination = Object.freeze({
    get available() { const output = getOutput(); return !isDisposed() && Boolean(output.configuration) && ['configured', 'disabled', 'enabled'].includes(output.state); },
    write(value) {
      const output = getOutput(); if (!this.available || !allowed() || !Number.isFinite(value) || value < 0 || value > 10) throw Error('Reviewed simulated amplitude control is unavailable.');
      const enabled = output.state === 'enabled';
      try { if (enabled) output.disable(); const actual = output.configure({ ...output.configuration, amplitude: value }); if (enabled) output.enable(); onChanged(actual); }
      catch (error) { output.disable(); throw error; }
    },
    safe() { const output = getOutput(); if (!isDisposed()) output.disable(); }
  });
  return Object.freeze({ destination, owner, authorized: allowed,
    channel: Object.freeze({ device: runtimeId, channel: channelId, direction: 'input', representation: 'number', unit: 'V', min: 0, max: 10 }),
    request() { if (!destination.available) throw Error('Configure the simulated generator first.'); return service.consumer.permissions.request(principal, scope, { duration: 'session' }); }
  });
}

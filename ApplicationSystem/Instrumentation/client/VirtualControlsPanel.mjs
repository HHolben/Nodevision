// Nodevision/ApplicationSystem/Instrumentation/client/VirtualControlsPanel.mjs
// Bind simulated knob and lamp models to reviewed device permissions and typed value connections.
import { createVirtualKnob, createVirtualLamp } from '../VirtualControlDevices.mjs';
import { createTypedValueConnection } from '../TypedValueConnection.mjs';

export function createVirtualControlsPanel(service, document) {
  const el = id => document.getElementById(id), admin = service.trusted.permissionAdmin, owner = admin.createSession('Virtual controls');
  const principal = admin.createPrincipal(owner, 'Virtual control connection'), providerId = 'instrument.virtual-controls', adapterId = 'virtual-control';
  const provider = service.trusted.registryAdmin.registerProvider({ id: providerId, name: 'Virtual controls', interfaceVersion: '1.0', origins: ['simulated'], transports: [], implementationTypes: [], operations: [], discovery: 'none' });
  provider.registerAdapter({ id: adapterId, name: 'Virtual knob and lamp', interfaceVersion: '1.0' });
  const knobs = new Map(), lamps = new Map(), routes = new Map(), staleRules = []; let pending, disposed = false;
  function register(model, kind) {
    const input = kind === 'knob', identity = { providerId, runtimeId: model.id }, channel = input ? 'value' : 'brightness', capability = input ? 'acquisition.scalar' : 'actuation.control';
    const descriptor = { schemaVersion: '1.0', identity, name: `Virtual ${kind} ${model.id.slice(-1)}`, origin: 'simulated', classifications: [input ? 'device.human.knob' : 'device.optical.indicator-lamp'], capabilities: [], channels: [{ id: channel, direction: input ? 'input' : 'output', unit: '%', range: { min: 0, max: 100 }, representation: { kind: 'scalar' }, capabilities: [{ id: capability, support: 'adapter' }] }] };
    const state = { schemaVersion: '1.0', ...identity, revision: 1, observedAt: Date.now(), availability: 'available', connection: 'connected', operation: 'ready', authorization: 'unknown', capabilities: [{ id: capability, status: 'available' }], channels: [{ id: channel, availability: 'available' }] };
    const registered = provider.registerDevice(adapterId, descriptor, state);
    return { model, registered, capability, channel: registered.channels[channel] };
  }
  for (const index of [1, 2]) { const knob = createVirtualKnob({ id: `knob-${index}` }), lamp = createVirtualLamp({ id: `lamp-${index}`, color: index === 1 ? '#ffbe32' : '#58aaff' }); knobs.set(knob.id, register(knob, 'knob')); lamps.set(lamp.id, register(lamp, 'lamp')); }
  function options(select, values) {
    const previous = select.value; select.replaceChildren();
    for (const [id] of values) { const option = document.createElement('option'); option.value = id; option.textContent = id; select.append(option); }
    if (values.has(previous)) select.value = previous;
  }
  function render() {
    options(el('virtual-knob-select'), knobs); options(el('virtual-lamp-select'), lamps);
    const knob = knobs.get(el('virtual-knob-select').value)?.model, lamp = lamps.get(el('virtual-lamp-select').value)?.model;
    el('virtual-knob').disabled = !knob; el('virtual-knob').setAttribute('aria-valuenow', String(knob?.value ?? 0));
    el('virtual-knob-pointer').style.transform = `rotate(${(knob?.value ?? 0) * 2.7 - 135}deg)`;
    el('virtual-knob-value').textContent = knob ? `${knob.value} ${knob.definition.unit}` : 'Unavailable';
    el('virtual-lamp').style.backgroundColor = lamp?.definition.color || '#888888'; el('virtual-lamp').style.opacity = String(lamp ? .15 + .85 * lamp.value / 100 : .15);
    el('virtual-lamp-value').textContent = lamp ? `${lamp.value}% brightness${lamp.value === 0 ? ' · safe off' : ''}` : 'Unavailable';
  }
  for (const entry of [...knobs.values(), ...lamps.values()]) entry.model.subscribe(render);
  el('virtual-knob-select').addEventListener('change', render); el('virtual-lamp-select').addEventListener('change', render); render();
  const status = value => { if (!disposed) el('virtual-control-status').textContent = value; };
  const run = fn => event => { try { fn(event); } catch (error) { status(error.message || 'Virtual control operation failed.'); } };
  const direct = event => { if (!event.isTrusted) throw Error('This operation requires a direct user action.'); };
  const operation = (entry, type) => ({ target: 'device', runtimeId: entry.registered.runtimeId, channelId: entry.channel, capability: entry.capability, operation: type === 'knob' ? 'subscribe' : 'actuation', accessMode: type === 'knob' ? 'subscribe' : 'write' });
  function updateFromPointer(event) {
    const knob = knobs.get(el('virtual-knob-select').value)?.model; if (!knob) return;
    const rect = event.currentTarget.getBoundingClientRect(), angle = Math.atan2(event.clientX - rect.left - rect.width / 2, rect.top + rect.height / 2 - event.clientY) * 180 / Math.PI;
    const value = Math.round(Math.max(0, Math.min(100, (Math.max(-135, Math.min(135, angle)) + 135) / 2.7))); knob.set(value);
  }
  el('virtual-knob').addEventListener('pointerdown', run(event => { direct(event); event.currentTarget.setPointerCapture(event.pointerId); updateFromPointer(event); }));
  el('virtual-knob').addEventListener('pointermove', run(event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) updateFromPointer(event); }));
  el('virtual-knob').addEventListener('keydown', run(event => {
    direct(event); const knob = knobs.get(el('virtual-knob-select').value)?.model; if (!knob) return;
    const delta = ['ArrowRight', 'ArrowUp'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowDown'].includes(event.key) ? -1 : 0;
    if (delta) { event.preventDefault(); knob.set(Math.max(0, Math.min(100, knob.value + delta))); }
  }));
  el('virtual-connect').addEventListener('click', run(event => {
    direct(event); if (pending) throw Error('Finish the pending review.');
    const knob = knobs.get(el('virtual-knob-select').value), lamp = lamps.get(el('virtual-lamp-select').value);
    if (!knob || !lamp || routes.has(lamp.model.id) || [...routes.values()].some(item => item.knob === knob)) throw Error('Select available unconnected controls.');
    const operations = [operation(knob, 'knob'), operation(lamp, 'lamp')], requests = [];
    try { for (const op of operations) requests.push(service.consumer.permissions.request(principal, op, { duration: 'session' })); }
    catch (error) { for (const request of requests) admin.cancelRequest(request); throw error; }
    pending = { knob, lamp, operations, requests };
    el('virtual-review-details').textContent = `Subscribe to ${knob.model.id} value and control ${lamp.model.id} brightness from 0 to 100%. The simulated lamp returns to off on revocation or disconnection.`;
    el('virtual-review').showModal(); status('Awaiting virtual connection review.');
  }));
  el('virtual-approve').addEventListener('click', run(event => {
    direct(event); if (!pending) throw Error('No virtual connection is awaiting review.');
    const item = pending; pending = null; const rules = [];
    try {
      for (const rule of staleRules.splice(0)) admin.clearRestriction(rule);
      for (const request of item.requests) { const decision = admin.decide(request, 'granted'); if (decision.status !== 'granted') throw Error('Connection approval failed.'); rules.push(decision.ruleId); }
      const channel = (entry, direction) => ({ device: entry.registered.runtimeId, channel: entry.channel, direction, representation: 'number', unit: '%', min: 0, max: 100 });
      const route = createTypedValueConnection({ source: item.knob.model, destination: item.lamp.model, sourceChannel: channel(item.knob, 'output'), destinationChannel: channel(item.lamp, 'input'), owner,
        authorized: () => item.operations.every(op => service.consumer.permissions.evaluate(principal, op).status === 'granted') });
      routes.set(item.lamp.model.id, { route, rules, knob: item.knob }); status('Virtual connection approved and active.');
    } catch (error) { for (const rule of rules) admin.revoke(rule); for (const request of item.requests) admin.cancelRequest(request); throw error; }
    finally { el('virtual-review').close(); }
  }));
  function cancel() { if (pending) { for (const id of pending.requests) admin.cancelRequest(id); pending = null; status('Virtual connection review cancelled.'); } }
  el('virtual-deny').addEventListener('click', run(event => { direct(event); cancel(); el('virtual-review').close(); }));
  el('virtual-review').addEventListener('close', cancel);
  const unlisten = admin.subscribe(event => {
    if (!['permission.revoked', 'permission.invalidated', 'permission.expired'].includes(event.type)) return;
    for (const [id, item] of routes) if (item.rules.includes(event.ruleId)) { item.route.disconnect(); routes.delete(id); staleRules.push(...item.rules); status('Virtual authorization ended; lamp is off.'); }
  });
  el('virtual-revoke').addEventListener('click', run(event => {
    direct(event); const item = routes.get(el('virtual-lamp-select').value); if (!item) throw Error('Selected lamp has no active connection.');
    for (const rule of item.rules) admin.revoke(rule); status('Virtual connection revoked; lamp is off.');
  }));
  el('virtual-dispose-knob').addEventListener('click', run(event => {
    direct(event); const id = el('virtual-knob-select').value, entry = knobs.get(id); if (!entry || pending) throw Error('Choose an available knob and finish any review.');
    entry.model.dispose(); provider.deregisterDevice(entry.registered.runtimeId); knobs.delete(id); render(); status('Knob disposed; its connections were closed.');
  }));
  el('virtual-dispose-lamp').addEventListener('click', run(event => {
    direct(event); const id = el('virtual-lamp-select').value, entry = lamps.get(id); if (!entry || pending) throw Error('Choose an available lamp and finish any review.');
    entry.model.dispose(); provider.deregisterDevice(entry.registered.runtimeId); lamps.delete(id); render(); status('Lamp disposed; its connection was closed.');
  }));
  return Object.freeze({ dispose() { if (disposed) return; cancel(); for (const item of routes.values()) item.route.disconnect(); routes.clear(); unlisten(); for (const entry of [...knobs.values(), ...lamps.values()]) entry.model.dispose(); admin.disposePrincipal(principal); admin.disposeSession(owner); provider.deregister(); disposed = true; } });
}

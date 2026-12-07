// Nodevision/ApplicationSystem/Instrumentation/VirtualControlDevices.mjs
// Independent simulated controls expose bounded state and events without owning a graphical view.
function observable(initial) {
  let value = initial, disposed = false; const listeners = new Set();
  function notify(event) {
    const errors = [];
    for (const listener of [...listeners]) try { listener(event); } catch (error) { errors.push(error); }
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) throw new AggregateError(errors, 'Virtual device listeners failed.');
  }
  return { get value() { return value; }, get available() { return !disposed; },
    set(next) { if (disposed) throw Error('Virtual device disposed.'); if (value !== next) { value = next; notify({ type: 'value', value }); } },
    subscribe(listener) { if (disposed || typeof listener !== 'function') throw Error('Virtual device unavailable.'); listeners.add(listener); return () => listeners.delete(listener); },
    dispose() { if (disposed) return; disposed = true; try { notify({ type: 'disposed' }); } finally { listeners.clear(); } }
  };
}

export function createVirtualKnob({ id, min = 0, max = 100, step = 1, initial = 0, unit = '%' } = {}) {
  if (typeof id !== 'string' || !id || ![min, max, step, initial].every(Number.isFinite) || min >= max || step <= 0 || (max - min) / step > 100000 || typeof unit !== 'string' || !unit) throw TypeError('Invalid virtual knob definition.');
  function valid(value) { const count = (value - min) / step; return Number.isFinite(value) && value >= min && value <= max && Math.abs(count - Math.round(count)) < 1e-7; }
  if (!valid(initial)) throw TypeError('Invalid initial knob value.');
  const state = observable(initial), definition = Object.freeze({ kind: 'virtual-knob', min, max, step, initial, unit });
  return Object.freeze({ id, definition, get available() { return state.available; }, get value() { return state.value; },
    set(value) { if (!valid(value)) throw RangeError('Knob value is outside its configured steps.'); state.set(value); }, subscribe: state.subscribe, dispose: state.dispose });
}

export function createVirtualLamp({ id, color = '#ffbe32', continuous = true } = {}) {
  if (typeof id !== 'string' || !id || typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color) || typeof continuous !== 'boolean') throw TypeError('Invalid virtual lamp definition.');
  const state = observable(0), definition = Object.freeze({ kind: 'virtual-lamp', min: 0, max: 100, unit: '%', color, continuous, safeValue: 0 });
  return Object.freeze({ id, definition, get available() { return state.available; }, get value() { return state.value; },
    write(value) { if (!Number.isFinite(value) || value < 0 || value > 100 || (!continuous && value !== 0 && value !== 100)) throw RangeError('Lamp value is unsupported.'); state.set(value); },
    safe() { if (state.available) state.set(0); }, subscribe: state.subscribe, dispose() { try { if (state.available) state.set(0); } finally { state.dispose(); } } });
}

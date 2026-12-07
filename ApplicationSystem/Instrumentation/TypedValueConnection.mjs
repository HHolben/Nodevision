// Nodevision/ApplicationSystem/Instrumentation/TypedValueConnection.mjs
// Route bounded event-driven values only between explicitly compatible, authorized virtual channels.
import { negotiateTypedSignalRoute } from './TypedSignalContract.mjs';

const destinations = new WeakSet(), sources = new WeakMap();

export function createTypedValueConnection({ source, destination, sourceChannel, destinationChannel, owner, authorized, conversion }) {
  if (!source || !destination || typeof source.subscribe !== 'function' || typeof destination.write !== 'function' || typeof destination.safe !== 'function' || typeof authorized !== 'function' || !owner || !sourceChannel || !destinationChannel) throw TypeError('Invalid typed connection endpoints.');
  const a = sourceChannel, b = destinationChannel, contract = negotiateTypedSignalRoute(a, b, conversion);
  if (contract.representation !== 'number') throw Error('A numeric connection requires event-driven values.');
  if (!source.available || !destination.available || authorized() !== true) throw Error('Virtual connection authorization denied.');
  if (destinations.has(destination)) throw Error('Destination already has an active or unconfirmed writer.');
  if (source === destination || destinations.has(source) || sources.has(destination)) throw Error('Chained or cyclic value routes are unsupported.');
  destinations.add(destination); sources.set(source, (sources.get(source) || 0) + 1);
  let connected = true, initializing = true, cleanupFailed = false, released = false, unsubscribe = () => {}, unsubscribeDestination = () => {};
  function release() {
    if (released || cleanupFailed) return;
    released = true; destinations.delete(destination);
    const count = sources.get(source); if (count === 1) sources.delete(source); else sources.set(source, count - 1);
  }
  function disconnect() {
    if (!connected) return;
    connected = false; const errors = [];
    for (const cleanup of [unsubscribe, unsubscribeDestination, () => destination.safe()]) try { cleanup(); } catch (error) { errors.push(error); }
    if (errors.length) { cleanupFailed = true; throw new AggregateError(errors, 'Virtual connection cleanup failed.'); }
    if (!initializing) release();
  }
  function deliver(value) {
    if (!connected) return;
    try {
      if (!source.available || !destination.available || authorized() !== true) { disconnect(); return; }
      destination.write(contract.convert(value));
    } catch (error) { disconnect(); throw error; }
  }
  function subscribe(target, listener, label) {
    let cleanup;
    try { cleanup = target.subscribe(listener); }
    catch (error) { cleanupFailed = true; throw error; }
    if (typeof cleanup !== 'function') { cleanupFailed = true; throw TypeError(`${label} subscription requires cleanup.`); }
    return cleanup;
  }
  try {
    if (typeof destination.subscribe === 'function') {
      const cleanup = subscribe(destination, event => { if (event.type === 'disposed') disconnect(); }, 'Destination');
      if (connected) unsubscribeDestination = cleanup; else { try { cleanup(); } catch (error) { cleanupFailed = true; throw error; } }
    }
    if (!connected) throw Error('Virtual connection ended during subscription.');
    const cleanup = subscribe(source, event => { if (event.type === 'disposed') disconnect(); else if (event.type === 'value') deliver(event.value); }, 'Source');
    if (connected) unsubscribe = cleanup; else { try { cleanup(); } catch (error) { cleanupFailed = true; throw error; } throw Error('Virtual connection ended during subscription.'); }
    deliver(source.value);
  } catch (error) { disconnect(); throw error; }
  finally { initializing = false; if (!connected) release(); }
  return Object.freeze({ owner, sourceChannel: contract.source, destinationChannel: contract.destination, conversion: contract.conversion,
    get connected() { return connected; }, get cleanupStatus() { return connected ? 'active' : cleanupFailed ? 'unknown' : 'confirmed'; }, disconnect });
}

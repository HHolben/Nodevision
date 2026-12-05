// Nodevision/ApplicationSystem/Instrumentation/TypedValueConnection.mjs
// Route bounded event-driven values only between explicitly compatible, authorized virtual channels.
export function createTypedValueConnection({ source, destination, sourceChannel, destinationChannel, owner, authorized }) {
  if (!source || !destination || typeof source.subscribe !== 'function' || typeof destination.write !== 'function' || typeof destination.safe !== 'function' || typeof authorized !== 'function' || !owner || !sourceChannel || !destinationChannel) throw TypeError('Invalid typed connection endpoints.');
  const a = sourceChannel, b = destinationChannel;
  if (a.direction !== 'output' || b.direction !== 'input' || a.representation !== 'number' || b.representation !== 'number' || a.unit !== b.unit || ![a.min, a.max, b.min, b.max].every(Number.isFinite) || a.min > a.max || b.min > a.min || b.max < a.max) throw Error('Incompatible virtual connection; explicit conversion is required.');
  if (!source.available || !destination.available || !authorized()) throw Error('Virtual connection authorization denied.');
  let connected = true, unsubscribe = () => {};
  function disconnect() { if (!connected) return; connected = false; unsubscribe(); destination.safe(); }
  function deliver(value) {
    if (!connected) return;
    if (!source.available || !destination.available || !authorized() || !Number.isFinite(value) || value < a.min || value > a.max || value < b.min || value > b.max) { disconnect(); return; }
    try { destination.write(value); } catch (error) { disconnect(); throw error; }
  }
  unsubscribe = source.subscribe(event => { if (event.type === 'disposed') disconnect(); else if (event.type === 'value') deliver(event.value); });
  try { deliver(source.value); } catch (error) { disconnect(); throw error; }
  return Object.freeze({ owner, sourceChannel: Object.freeze({ ...a }), destinationChannel: Object.freeze({ ...b }), get connected() { return connected; }, disconnect });
}

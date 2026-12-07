// Nodevision/ApplicationSystem/Instrumentation/TypedSignalContract.mjs
// Validate value and sampled routes, including explicit bounded affine unit conversion.
export function negotiateTypedSignalRoute(source, destination, conversion) {
  const valid = channel => channel && typeof channel.device === 'string' && channel.device && typeof channel.channel === 'string' && channel.channel &&
    ['number', 'sampled-signal'].includes(channel.representation) && typeof channel.unit === 'string' && channel.unit && Number.isFinite(channel.min) && Number.isFinite(channel.max) && channel.min <= channel.max &&
    (channel.sampleRate === undefined || (channel.representation === 'sampled-signal' && Number.isFinite(channel.sampleRate) && channel.sampleRate > 0));
  if (!valid(source) || !valid(destination) || source.direction !== 'output' || destination.direction !== 'input' || source.representation !== destination.representation) throw TypeError('Incompatible typed signal endpoints.');
  let scale = 1, offset = 0;
  if (conversion !== undefined) {
    if (!conversion || Object.keys(conversion).sort().join(',') !== 'from,offset,scale,to' || conversion.from !== source.unit || conversion.to !== destination.unit || !Number.isFinite(conversion.scale) || conversion.scale === 0 || !Number.isFinite(conversion.offset)) throw TypeError('Invalid explicit signal conversion.');
    ({ scale, offset } = conversion);
  } else if (source.unit !== destination.unit) throw Error('Incompatible units; explicit conversion is required.');
  const converted = [source.min * scale + offset, source.max * scale + offset];
  if (!converted.every(Number.isFinite) || Math.min(...converted) < destination.min || Math.max(...converted) > destination.max) throw Error('Converted source range exceeds destination bounds.');
  if (source.representation === 'sampled-signal' && source.sampleRate !== undefined && destination.sampleRate !== undefined && source.sampleRate !== destination.sampleRate) throw Error('Sample rates differ; explicit resampling is required.');
  const acceptedSource = Object.freeze({ ...source }), acceptedDestination = Object.freeze({ ...destination });
  return Object.freeze({ representation: acceptedSource.representation, source: acceptedSource, destination: acceptedDestination, conversion: Object.freeze({ from: acceptedSource.unit, to: acceptedDestination.unit, scale, offset }),
    convert(value) { if (!Number.isFinite(value) || value < acceptedSource.min || value > acceptedSource.max) throw RangeError('Signal value outside source bounds.'); const output = value * scale + offset; if (!Number.isFinite(output) || output < acceptedDestination.min || output > acceptedDestination.max) throw RangeError('Signal value outside destination bounds.'); return output; } });
}

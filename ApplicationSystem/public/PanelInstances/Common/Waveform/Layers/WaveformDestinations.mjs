// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Layers/WaveformDestinations.mjs
// This module describes inert logical waveform assignments and evaluates effective signal compatibility separately from availability and execution authorization.
const noOutput = Object.freeze({ id: 'none', type: 'none', name: 'No output', channels: Object.freeze([]), availability: 'available', executionImplemented: false, physical: false, capabilities: Object.freeze({ complete: false, acceptedUnits: null, representation: null, channelCount: null, sampleRates: null, memory: null, frequencyRange: null, amplitude: null, offset: null, dc: null, continuous: null, repeat: null, arbitrary: null, synchronization: null, explicitActivation: null, mixing: null }) });
const audio = Object.freeze({ id: 'system-audio', type: 'logical-audio', name: 'System audio (logical; output not implemented)', channels: Object.freeze([{ id: 'left', name: 'Left' }, { id: 'right', name: 'Right' }].map(Object.freeze)), availability: 'unknown', executionImplemented: false, physical: false, capabilities: Object.freeze({ complete: false, acceptedUnits: Object.freeze(['']), representation: 'uniform-discrete', channelCount: 2, sampleRates: null, memory: null, frequencyRange: null, amplitude: null, offset: null, dc: null, continuous: null, repeat: null, arbitrary: null, synchronization: null, explicitActivation: null, mixing: null }) });
const descriptors = Object.freeze([noOutput, audio]);
export const NO_OUTPUT = Object.freeze({ destinationId: 'none', channelId: null });
export function listWaveformDestinations() { return descriptors; }
export function validateDestination(ref, catalog = descriptors) {
  if (!ref || typeof ref.destinationId !== 'string') throw new TypeError('Invalid destination assignment');
  const destination = catalog.find(item => item.id === ref.destinationId);
  if (!destination) throw new Error('Unknown destination');
  if (destination.id === 'none' ? ref.channelId !== null : !destination.channels.some(item => item.id === ref.channelId)) throw new Error('Invalid destination channel');
  return Object.freeze({ destinationId: destination.id, channelId: ref.channelId });
}
export function describeDestination(ref, signal, assignments = [], layerId = null, catalog = descriptors) {
  const assignment = validateDestination(ref, catalog), destination = catalog.find(item => item.id === assignment.destinationId);
  const conflicts = assignment.destinationId === 'none' ? [] : assignments.filter(item => item.id !== layerId && item.destination?.destinationId === assignment.destinationId && item.destination.channelId === assignment.channelId).map(item => item.id);
  const { acceptedUnits, sampleRates, amplitude } = destination.capabilities, extrema = signal.extrema();
  const incompatible = (acceptedUnits && !acceptedUnits.includes(signal.unit)) || (sampleRates && (signal.rate < sampleRates.min || signal.rate > sampleRates.max)) || (amplitude && (extrema.min < amplitude.min || extrema.max > amplitude.max));
  const compatibility = destination.id === 'none' ? 'not-applicable' : incompatible ? 'incompatible' : destination.capabilities.complete === true && acceptedUnits && sampleRates && amplitude ? 'compatible' : 'unknown';
  return Object.freeze({ valid: true, compatibility, availability: destination.availability, executionImplemented: destination.executionImplemented,
    authorization: 'not-requested', active: 'not-executing', conflict: conflicts.length ? 'unresolved' : 'none', conflicts,
    effective: destination.id === 'none' ? null : { unit: signal.unit, rate: signal.rate, interval: signal.interval, count: signal.count, extrema } });
}

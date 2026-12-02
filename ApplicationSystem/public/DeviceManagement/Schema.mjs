// Nodevision/ApplicationSystem/public/DeviceManagement/Schema.mjs
// This module defines the versioned serializable device and channel descriptor schema.

// Declarative schema for the serializable descriptor; unknown fields are rejected.
const str = 'string', num = 'number', bool = 'boolean';
const list = item => ({ list: item });
const obj = (fields, required = []) => ({ fields, required });
const choice = (...values) => ({ choice: values });
const identifier = 'identifier';
const metadata = 'json';
const capability = obj({ id: identifier, support: choice('hardware', 'adapter', 'potential'), description: str }, ['id', 'support']);
const timing = obj({ mode: choice('uniform', 'irregular', 'event', 'on-demand', 'unknown'), sampleRate: num, updateRate: num, clock: str, timestampBasis: str, discontinuitiesPossible: bool, missingSamplesPossible: bool });
const representation = obj({ kind: choice('boolean', 'discrete', 'scalar', 'vector', 'sampled-signal', 'event', 'command', 'image', 'video', 'spatial', 'measurement', 'binary'), encoding: str, sampleFormat: str, bitDepth: num, channelCount: num }, ['kind']);
const range = obj({ min: num, max: num });
const calibration = obj({ description: str, scale: num, offset: num, reference: str });
const access = obj({ mode: choice('shared', 'exclusive', 'unknown'), requirements: list(str) });
const channel = obj({ id: str, name: str, direction: choice('input', 'output', 'bidirectional'), capabilities: list(capability), representation, physicalSignal: choice('analog', 'digital', 'mixed', 'unknown'), quantity: str, unit: str, range, resolution: num, timing, calibration, access, operatingLimits: range, metadata }, ['id', 'direction', 'capabilities', 'representation']);
const identity = obj({ runtimeId: str, persistentId: str, providerId: str, providerDeviceId: str, persistentScope: str }, ['runtimeId', 'providerId']);
const provenance = obj({ classification: identifier, source: str, confidence: choice('unknown', 'low', 'medium', 'high', 'verified'), evidence: str }, ['classification', 'source']);
const composition = obj({ components: list(obj({ runtimeId: str, role: str }, ['runtimeId'])) }, ['components']);
export const DEVICE_SCHEMA = obj({
  schemaVersion: choice('1.0'), identity, name: str, userLabel: str, manufacturer: str,
  model: str, serialNumber: str, classifications: list(identifier), origin: choice('physical', 'virtual', 'simulated', 'unknown'),
  composition, transports: list(identifier), capabilities: list(capability), channels: list(channel),
  identification: obj({ confidence: choice('unknown', 'low', 'medium', 'high', 'verified'), source: str, evidence: str }),
  classificationProvenance: list(provenance),
  endpoint: obj({ kind: choice('audioinput', 'audiooutput', 'videoinput'), defaultRole: choice('default', 'communications', 'unknown'), outputSelection: choice('supported', 'unsupported', 'unknown'), accessMechanism: identifier }, ['kind', 'defaultRole', 'accessMechanism']), metadata
}, ['schemaVersion', 'identity', 'classifications', 'origin', 'capabilities', 'channels']);

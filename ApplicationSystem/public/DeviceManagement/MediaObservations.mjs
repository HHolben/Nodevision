// Nodevision/ApplicationSystem/public/DeviceManagement/MediaObservations.mjs
// This module converts browser media endpoint information into conservative serializable device observations without opening devices.

const kinds = {
  audioinput: { classification: 'device.audio.input', direction: 'input', representation: 'sampled-signal', capabilities: ['acquisition.sampled-signal'] },
  audiooutput: { classification: 'device.audio.output', direction: 'output', representation: 'sampled-signal', capabilities: ['generation.sampled-signal'] },
  videoinput: { classification: 'device.optical.video-input', direction: 'input', representation: 'video', capabilities: ['acquisition.video', 'acquisition.image'] }
};

export function mediaObservation(info, outputSelection) {
  const spec = kinds[info.kind];
  // Some browsers expose one real input with an empty ID before permission.
  if (!spec || typeof info.deviceId !== 'string' || (!info.deviceId && info.kind !== 'audioinput') || info.deviceId.length > 200 || /[\x00-\x1f\x7f]/.test(info.deviceId)) return null;
  const label = info.label ?? '';
  const groupId = info.groupId ?? '';
  if (typeof label !== 'string' || label.length > 512 || typeof groupId !== 'string' || groupId.length > 512) return null;
  const localId = JSON.stringify([info.kind, info.deviceId]);
  const capabilities = spec.capabilities.map(id => ({ id, support: 'potential' }));
  const identity = { providerId: 'browser.media', runtimeId: 'observation', providerDeviceId: localId };
  const descriptor = { schemaVersion: '1.0', identity, origin: 'unknown', classifications: [spec.classification], capabilities: [],
    channels: [{ id: 'endpoint', direction: spec.direction, representation: { kind: spec.representation }, capabilities }],
    classificationProvenance: [{ classification: spec.classification, source: 'browser media device kind', confidence: 'high' }],
    endpoint: { kind: info.kind, defaultRole: info.deviceId === 'default' ? 'default' : info.deviceId === 'communications' ? 'communications' : 'unknown', accessMechanism: 'browser.media', ...(info.kind === 'audiooutput' ? { outputSelection } : {}) },
    metadata: { ...(groupId ? { groupId } : {}) } };
  if (label.trim()) descriptor.name = label;
  return { localId, descriptor };
}

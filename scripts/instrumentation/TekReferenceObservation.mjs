// Project an explicit engineering USB identification into DMS without granting any operation.
import { normalizeDeviceDescriptor } from '../../ApplicationSystem/public/DeviceManagement/Descriptor.mjs';

export function tekReferenceObservation(report) {
  const serial = report?.identity?.serial;
  if (!/^\/dev\/usbtmc(?:0|[1-9][0-9]{0,5})$/.test(report?.device || '') || !/^[A-Za-z0-9._-]{1,64}$/.test(serial || '') || report.identity?.manufacturer?.toUpperCase() !== 'TEKTRONIX' || report.identity?.model?.toUpperCase() !== 'DPO2004B') throw TypeError('A matching DPO2004B USB identification report is required.');
  const providerId = 'engineering.tek-usb', localId = JSON.stringify([serial]), channels = Array.from({ length: 4 }, (_, index) => ({ id: `ch${index + 1}`,
    name: `CH${index + 1}`, direction: 'input', unit: 'V', representation: { kind: 'sampled-signal' }, capabilities: [{ id: 'acquisition.sampled-signal', support: 'potential' }] }));
  const descriptor = normalizeDeviceDescriptor({ schemaVersion: '1.0', identity: { providerId, runtimeId: 'observation', providerDeviceId: localId },
    name: 'Tektronix DPO2004B', manufacturer: 'TEKTRONIX', model: 'DPO2004B', serialNumber: serial, origin: 'physical',
    transports: ['transport.usb'], classifications: ['device.measurement.oscilloscope'], capabilities: [], channels,
    identification: { confidence: 'low', source: 'selected USBTMC endpoint and instrument identity response', evidence: 'Unauthenticated engineering report; no authority granted.' },
    metadata: { transportDetail: 'Linux USBTMC', requirements: 'Explicit operating-system permission and separate acquisition authorization.', source: 'untrusted local engineering report' } });
  const state = { schemaVersion: '1.0', providerId, runtimeId: 'observation', revision: 1, observedAt: Date.now(), availability: 'unknown', connection: 'unknown', operation: 'unknown',
    authorization: 'unknown', capabilities: [], channels: channels.map(channel => ({ id: channel.id, availability: 'unknown' })) };
  return Object.freeze({ localId, descriptor, state });
}

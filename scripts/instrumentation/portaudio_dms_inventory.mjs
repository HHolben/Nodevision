#!/usr/bin/env node
// Explicit engineering inventory: list through the existing Python reference, then reconcile into DMS.
// It does not open a recording stream or register the provider with the application server.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createApplicationDeviceService } from '../../ApplicationSystem/public/DeviceManagement/ApplicationDeviceService.mjs';
import { registerPortAudioDiscovery } from './PortAudioDiscovery.mjs';

const run = promisify(execFile), script = fileURLToPath(new URL('./microphone_reference.py', import.meta.url));
const service = createApplicationDeviceService({});
const registration = registerPortAudioDiscovery(service.trusted, async () => {
  const { stdout } = await run('python3', [script, 'list'], { timeout: 15000, maxBuffer: 1024 * 1024 });
  return JSON.parse(stdout);
});
try {
  const status = await service.consumer.refresh('engineering.portaudio');
  if (!['success', 'empty', 'incomplete'].includes(status.status)) throw Error(`Enumeration failed: ${status.status}`);
  console.log(JSON.stringify({ status, devices: service.consumer.list().map(({ descriptor, state }) => ({ name: descriptor.name,
    runtimeId: descriptor.identity.runtimeId, origin: descriptor.origin, channels: descriptor.channels.map(({ direction }) => direction),
    availability: state.availability, operation: state.operation, authorization: state.authorization })) }, null, 2));
} finally { registration.dispose(); service.dispose(); }

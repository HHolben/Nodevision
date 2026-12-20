// File Manager presentation for the two compound IoT source types.
export function iotFileType(name) {
  const lower = String(name || '').toLowerCase();
  if (lower.endsWith('.nodevision.iot.ino')) return { icon: '🔌', description: 'Nodevision IoT Arduino firmware' };
  if (lower.endsWith('.nodevision.iot.cpp')) return { icon: '🔌', description: 'Nodevision IoT C++ firmware' };
  return null;
}

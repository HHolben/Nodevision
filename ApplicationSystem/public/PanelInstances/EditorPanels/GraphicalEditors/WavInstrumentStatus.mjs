// Describe only capabilities actually available to this workspace. Identification
// approval is scoped to *IDN? and does not grant acquisition permission.
export function wavInstrumentStatus({ source, identified, canIdentify = false, canEnroll = false, profile } = {}) {
  if (!source || source.origin !== 'physical' || !source.id?.startsWith('usbtmc-')) return null;
  if (source.connection === 'disconnected') return 'Instrument disconnected. Reconnect it and refresh inputs.';
  if (profile && source.availability === 'available') return 'Instrument available. Waveform acquisition requires its own review.';
  const name = [identified?.manufacturer, identified?.model].filter(value => typeof value === 'string' && value.trim()).join(' ');
  const prefix = identified ? `Instrument identified${name ? ` — ${name}` : ''}.` : 'USB instrument detected.';
  const identify = !identified && canIdentify ? ' Select Identify Instrument to review its identity.' : '';
  const permission = /permissions do not allow/i.test(source.diagnostic || '') ? ' Device permissions do not allow communication; see Instrument diagnostics.' : '';
  const enrollment = canEnroll ? ' Select Review selected USB device to request enrollment. Acquisition requires a separate review.' : ' Waveform acquisition is unavailable in this workspace.';
  return prefix + permission + identify + (identified ? ' Identification does not authorize acquisition.' : '') + enrollment;
}

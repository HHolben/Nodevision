// Nodevision/ApplicationSystem/Instrumentation/TekWaveformDocument.mjs
// This module maps a decoded Tektronix capture into the existing format-independent waveform document.

import { createChannel } from '../public/PanelInstances/Common/Waveform/Channel.mjs';
import { createDocument } from '../public/PanelInstances/Common/Waveform/Document.mjs';

export function createTekWaveformDocument(capture, { id } = {}) {
  const waveform = capture?.waveform, calibration = waveform?.calibration;
  if (typeof id !== 'string' || !id || !(waveform?.raw instanceof Int32Array) || !calibration || capture?.identity?.model !== 'DPO2004B') throw TypeError('A decoded DPO2004B capture and document identifier are required.');
  const channel = createChannel({ id: waveform.channel, name: waveform.channel, samples: waveform.raw,
    timing: { interval: calibration.xIncrement, origin: calibration.xZero },
    calibration: { rawOffset: calibration.yOffset, multiplier: calibration.yMultiplier, physicalOffset: calibration.yZero, unit: 'V' },
    metadata: { bytesPerPoint: calibration.bytesPerPoint, format: calibration.format, byteOrder: calibration.byteOrder, pointOffset: calibration.pointOffset } });
  return createDocument({ id, channels: [channel], provenance: { sourceType: 'acquisition', instrument: capture.identity, channelIdentifier: waveform.channel, acquisitionCount: capture.acquisitionCount } });
}

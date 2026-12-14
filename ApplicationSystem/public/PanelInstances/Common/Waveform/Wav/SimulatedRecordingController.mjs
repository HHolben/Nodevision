// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/SimulatedRecordingController.mjs
// This module binds the shared recording controller to the fixed hardware-free simulation interface.

import { createSimulationOnlySession } from '../../../../DeviceManagement/SimulationOnlySession.mjs';
import { createRecordingController } from './RecordingController.mjs';
import { createSimulatedScopeRecordingSession } from './SimulatedScopeRecordingSession.mjs';
import { isBuiltInRecordingSource } from '../../../../DeviceManagement/SimulatedRecordingSources.mjs';

export function createSimulatedRecordingController(document, { onChange = () => {}, onSamples, onScopeMetadata } = {}) {
  return createRecordingController(document, { onChange, sourceLabel: 'Simulated recording',
    createSession({ sampleRate, channels, frames, shape, frequency, amplitude, onUpdate, source, sourceInstanceId, selectedChannels, unitsPerFullScale, rateMode, adoptSampleRate }) {
      if (source && !isBuiltInRecordingSource(source, sourceInstanceId)) throw Error('The selected source has no approved simulation adapter.');
      if (source === 'scope') { if (!Array.isArray(selectedChannels) || selectedChannels.length !== channels) throw Error('Scope channel selection changed.'); return createSimulatedScopeRecordingSession({ sampleRate, frames, selectedChannels, frequency, amplitude, unitsPerFullScale, destinationRate: adoptSampleRate ? sampleRate : document.format.sampleRate, rateMode, onUpdate, onSamples, onMetadata: onScopeMetadata }); }
      return createSimulationOnlySession({ sampleRate, channels, frames, shape, frequency, amplitude, onUpdate, onSamples });
    } });
}

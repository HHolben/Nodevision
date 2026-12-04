// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/SimulatedRecordingController.mjs
// This module binds the shared recording controller to the fixed hardware-free simulation interface.

import { createSimulationOnlySession } from '../../../../DeviceManagement/SimulationOnlySession.mjs';
import { createRecordingController } from './RecordingController.mjs';

export function createSimulatedRecordingController(document, { onChange = () => {} } = {}) {
  return createRecordingController(document, { onChange, sourceLabel: 'Simulated recording',
    createSession({ sampleRate, channels, frames, shape, frequency, amplitude, onUpdate }) {
      return createSimulationOnlySession({ sampleRate, channels, frames, shape, frequency, amplitude, onUpdate });
    } });
}

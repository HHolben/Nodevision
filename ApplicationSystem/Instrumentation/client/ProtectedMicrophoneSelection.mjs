// Nodevision/ApplicationSystem/Instrumentation/client/ProtectedMicrophoneSelection.mjs
// Bind a reviewed microphone to catalog and endpoint invalidation, coalescing both notifications.
import { createRecordingSourceSelection } from '../../public/PanelInstances/Common/Waveform/Wav/RecordingSourceSelection.mjs';

export function createProtectedMicrophoneSelection({ catalog, binding, runtimeId, channelIds, isCurrent, invalidate }) {
  const selection = createRecordingSourceSelection({ catalog });
  try { selection.select(runtimeId); selection.selectChannels(channelIds.map((_, index) => index)); }
  catch (error) { selection.dispose(); throw error; }
  let pending = false;
  const changed = () => {
    if (pending) return; pending = true;
    queueMicrotask(() => { if (isCurrent(selection)) invalidate(selection); });
  };
  selection.subscribe(event => { if (event?.type === 'invalidated') changed(); });
  try { binding.subscribeInvalidation(changed); } catch (error) { selection.dispose(); throw error; }
  return selection;
}

export async function invalidateProtectedMicrophone({ document, controller, livePreview, clearPlayback, status, revoke, setClosing, release, getCleanupStatus = () => 'adapter-stop-completed' }) {
  let unconfirmed = false;
  try {
    setClosing(true); revoke(); const dialog = document.getElementById('review'); if (dialog.open) dialog.close();
    clearPlayback(); livePreview.clear(); await controller.cancel(); release();
    unconfirmed = ['adapter-stop-failed', 'timed-out'].includes(getCleanupStatus());
    status(unconfirmed ? 'Microphone changed or disconnected; cleanup is unconfirmed.' : 'Microphone changed or disconnected; pending samples were discarded.');
  } catch { unconfirmed = true; status('Microphone changed or disconnected; cleanup is unconfirmed.'); }
  finally { if (!unconfirmed) setClosing(false); }
}

// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/RecordingSourceInvalidation.mjs
// This module discards an active or staged recording when its selected catalog source disappears and reports cleanup without retaining the source's samples.
export function observeRecordingSource(selection, { controller, cancel, status, disposed }) {
  return selection.subscribe(event => {
    if (event?.type !== 'invalidated' || disposed()) return;
    if (controller()?.resultReleased === true) { status('Recording input became unavailable; the released recording remains ready to apply.'); return; }
    if (['preparing', 'awaiting-approval', 'recording', 'review'].includes(controller()?.state)) {
      let pending; try { pending = cancel(); } catch { if (!disposed()) status('Recording input became unavailable; cleanup is unconfirmed.'); return; }
      Promise.resolve(pending).then(() => { if (!disposed()) status(controller()?.state === 'idle' ? 'Recording input became unavailable; pending samples were discarded.' : 'Recording input became unavailable; cleanup is unconfirmed.'); }, () => { if (!disposed()) status('Recording input became unavailable; cleanup is unconfirmed.'); });
    } else status('Recording input became unavailable; select an available source.');
  });
}

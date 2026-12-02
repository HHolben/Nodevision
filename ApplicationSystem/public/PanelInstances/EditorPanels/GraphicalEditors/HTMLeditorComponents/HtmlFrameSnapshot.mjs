// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlFrameSnapshot.mjs
// This module verifies that a committed canonical snapshot is safe to use with or without its editing frame.

export function notifyHtmlFrameChange(callback, dirty, error) {
  try { callback?.(dirty, error); }
  catch (failure) { console.error('HTML editor status notification failed:', failure); }
}

export function readHtmlFrameSnapshot({ current, state, observer, hasSource, projection, native, syncError,
  uncommitted, content, readProjection, markUncommitted, markCommitted }) {
  if (state === 'replacing' || state === 'replacement-failed') throw new Error('The editing frame is being replaced or requires recovery.');
  if (native?.pending) throw new Error('A native editing operation is still in progress.');
  try { current(); } catch (error) {
    if (state !== 'open' || !observer || !hasSource || !projection) throw error;
    const changed = observer.takeRecords().length > 0;
    if (changed) markUncommitted();
    if (changed || uncommitted || syncError) throw new Error('The unavailable editing projection contains uncommitted changes; those changes cannot be saved.');
    return content();
  }
  let projected;
  try { projected = readProjection(); }
  catch (error) { markUncommitted(); throw error; }
  const records = observer?.takeRecords() || [];
  if (records.length || syncError || projected !== projection) {
    markUncommitted();
    throw new Error('The editing projection contains uncommitted changes; those changes cannot be saved.');
  }
  markCommitted();
  return content();
}

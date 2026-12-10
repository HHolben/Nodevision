// Nodevision/ApplicationSystem/public/PanelInstances/Common/Waveform/Wav/ScopeEditHistory.mjs
// This module carries a bounded, explicitly incomplete history of consecutive scope conversions.
export function priorScopeEdits(previous) {
  if (previous != null && (typeof previous !== 'object' || Array.isArray(previous))) throw TypeError('Invalid scope manifest history.');
  const { priorScopeEdits: prior = [], priorScopeEditsOmitted: omitted = 0, priorScopeEditsNote, wavSha256, ...edit } = previous || {};
  if (!Array.isArray(prior) || prior.length > 8 || prior.some(item => !item || typeof item !== 'object' || Array.isArray(item) || ['priorScopeEdits', 'priorScopeEditsOmitted', 'priorScopeEditsNote', 'wavSha256'].some(key => Object.hasOwn(item, key))) || !Number.isSafeInteger(omitted) || omitted < 0) throw TypeError('Invalid scope manifest history.');
  const all = previous ? [...prior, edit] : [], dropped = Math.max(0, all.length - 8);
  if (!Number.isSafeInteger(omitted + dropped)) throw TypeError('Invalid scope manifest history.');
  return { priorScopeEdits: all.slice(-8), priorScopeEditsOmitted: omitted + dropped,
    priorScopeEditsNote: 'Known consecutive scope edits only; other edits may be missing, later edits may overwrite samples, and prior entries do not have individual WAV hashes.' };
}

// Nodevision/scripts/r1/campaignClassification.mjs
// Classify completed campaign groups without hiding failure or blocked output.
export function classifyCampaignGroup({ timedOut, code, blockedExit, sawFailure, sawBlocked }) {
  if (timedOut || sawFailure) return 'FAIL';
  if (code !== 0 && code !== blockedExit) return 'FAIL';
  if (sawBlocked || (blockedExit !== undefined && code === blockedExit)) return 'BLOCKED';
  return code === 0 ? 'PASS' : 'FAIL';
}
export function campaignExitCode(results) {
  if (results.some(item => item.status === 'FAIL')) return 1;
  return results.some(item => item.status === 'BLOCKED' || item.status === 'NOT IMPLEMENTED') ? 2 : 0;
}

// Nodevision/ApplicationSystem/Instrumentation/TekReadOnlyQueries.mjs
// Reviewed DPO2000B queries only; no generic instrument command surface.
const queries = new Set(['*IDN?', 'ACQUIRE:STATE?', 'ACQUIRE:NUMACQ?', 'DATA:SOURCE?', 'DATA:ENCDG?', 'DATA:START?', 'DATA:STOP?', 'CURVE?', ...['NR_PT', 'BYT_NR', 'BN_FMT', 'BYT_OR', 'PT_FMT', 'PT_ORDER', 'PT_OFF', 'XINCR', 'XZERO', 'XUNIT', 'YMULT', 'YOFF', 'YZERO', 'YUNIT', 'ENCDG', 'RECORDLENGTH'].map(field => `WFMOUTPRE:${field}?`)]);
export function isTekReadOnlyQuery(value) { return queries.has(value); }
const transferSetup = new Set(['DATA:SOURCE CH1', 'DATA:ENCDG RIBINARY', 'DATA:START 1', 'DATA:STOP 100000']);
export function isTekTransferSetup(value) { return transferSetup.has(value); }

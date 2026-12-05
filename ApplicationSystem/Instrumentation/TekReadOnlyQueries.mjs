// Nodevision/ApplicationSystem/Instrumentation/TekReadOnlyQueries.mjs
// Reviewed DPO2000B queries only; no generic instrument command surface.
const queries = new Set(['*IDN?', 'ACQUIRE:STATE?', 'ACQUIRE:NUMACQ?', 'DATA:SOURCE?', 'CURVE?', ...['NR_PT', 'BYT_NR', 'BN_FMT', 'BYT_OR', 'PT_FMT', 'PT_OFF', 'XINCR', 'XZERO', 'XUNIT', 'YMULT', 'YOFF', 'YZERO', 'YUNIT', 'ENCDG'].map(field => `WFMOUTPRE:${field}?`)]);
export function isTekReadOnlyQuery(value) { return queries.has(value); }

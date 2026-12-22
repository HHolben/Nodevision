// Nodevision/ApplicationSystem/Instrumentation/TekReadOnlyQueries.mjs
// Reviewed DPO2000B queries only; no generic instrument command surface.
const queries = new Set(['*IDN?', '*OPC?', 'SELECT:CH1?', 'ACQUIRE:STATE?', 'ACQUIRE:NUMACQ?', 'DATA:SOURCE?', 'DATA:ENCDG?', 'DATA:RESOLUTION?', 'DATA:COMPOSITION?', 'DATA:COMPOSITION:AVAILABLE?', 'DATA:START?', 'DATA:STOP?', 'CURVE?', ...['NR_PT', 'BYT_NR', 'BN_FMT', 'BYT_OR', 'PT_FMT', 'PT_ORDER', 'PT_OFF', 'XINCR', 'XZERO', 'XUNIT', 'YMULT', 'YOFF', 'YZERO', 'YUNIT', 'ENCDG', 'RECORDLENGTH'].map(field => `WFMOUTPRE:${field}?`)]);
// Fixed read-only AFG3102 inspection queries. No settings or output commands.
for (const channel of [1, 2]) for (const query of [`OUTP${channel}:STAT?`, `OUTP${channel}:IMP?`, `SOUR${channel}:FUNC?`, `SOUR${channel}:FREQ?`, `SOUR${channel}:VOLT?`, `SOUR${channel}:VOLT:UNIT?`, `SOUR${channel}:VOLT:OFFS?`]) queries.add(query);
export function isTekReadOnlyQuery(value) { return queries.has(value); }
const transferSetup = new Set(['DATA:SOURCE CH1', 'DATA:ENCDG RIBINARY', 'DATA:START 1']);
export function isTekTransferSetup(value) { const stop = /^DATA:STOP ([1-9][0-9]{0,5})$/.exec(value); return transferSetup.has(value) || !!stop && Number(stop[1]) <= 100000; }

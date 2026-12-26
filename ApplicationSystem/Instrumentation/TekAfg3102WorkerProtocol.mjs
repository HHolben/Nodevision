// Narrow protocol for a protected AFG3102 worker. This is not an arbitrary
// SCPI surface; every accepted command belongs to the typed output adapter.
const inspection = new Set(['*IDN?', '*OPC?', 'TRACE:DATA? EMEMORY']);
for (const n of [1,2]) for (const suffix of [`OUTP${n}:STAT?`,`OUTP${n}:IMP?`,`OUTP${n}:POL?`,`SOUR${n}:FUNC?`,`SOUR${n}:FREQ?`,`SOUR${n}:VOLT?`,`SOUR${n}:VOLT:UNIT?`,`SOUR${n}:VOLT:OFFS?`,`SOUR${n}:FREQ:CONC?`,`SOUR${n}:VOLT:CONC?`,`SOUR${n}:FREQ:MODE?`,`SOUR${n}:COMB:FEED?`,...['BURST','AM','FM','PM','FSK','PWM'].map(mode=>`SOUR${n}:${mode}:STAT?`)]) inspection.add(suffix);
export function isAfg3102WorkerCommand(value) {
  if (typeof value !== 'string' || value.length > 128) return false;
  if (inspection.has(value)) return true;
  if (/^OUTP[12]:STAT (?:ON|OFF)$/.test(value) || /^OUTP[12]:IMP (?:50|INFINITY)$/.test(value) || /^SOUR[12]:FUNC EMEMORY$/.test(value)) return true;
  const match = /^SOUR[12]:(FREQ|VOLT|VOLT:OFFS) ([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)$/.exec(value);
  if (!match) return false;
  const number = Number(match[2]); if (!Number.isFinite(number)) return false;
  return match[1] === 'FREQ' ? number >= .001 && number <= 50e6 : match[1] === 'VOLT' ? number >= .02 && number <= 20 : Math.abs(number) <= 10;
}

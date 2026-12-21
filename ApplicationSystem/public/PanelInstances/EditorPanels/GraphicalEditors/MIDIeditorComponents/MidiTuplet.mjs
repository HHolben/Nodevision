// Express an irregular integer MIDI-tick interval exactly as a written tuplet.
import { NOTATION_RHYTHMS } from './MidiRhythmValues.mjs';
const gcd=(a,b)=>b?gcd(b,a%b):a;
export function midiTupletForTicks(division,ticks) {
  if(!Number.isSafeInteger(division)||division<1||!Number.isSafeInteger(ticks)||ticks<1)throw Error('Invalid tuplet duration.');
  const actual=ticks*128;
  const candidates=NOTATION_RHYTHMS.map(([duration,beats])=>({duration,nominal:Math.round(division*beats*128)})).filter(value=>value.nominal>=actual);
  if(!candidates.length)throw Error('Tuplet duration is too long.');
  const best=candidates.reduce((a,b)=>a.nominal<b.nominal?a:b),factor=gcd(actual,best.nominal);
  return {duration:best.duration,numNotes:best.nominal/factor,notesOccupied:actual/factor};
}
export function attachMidiTuplet(vf,note,tuplet) {
  return tuplet ? new vf.Tuplet([note],{numNotes:tuplet.numNotes,notesOccupied:tuplet.notesOccupied,ratioed:true,bracketed:true}) : null;
}

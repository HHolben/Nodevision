// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiRhythmValues.mjs
// This module supplies the shared notation duration vocabulary for notes and authored rests. Values are measured in quarter-note beats and retain their dotted notation identities.
export const RHYTHMS = [['wd',6],['w',4],['hd',3],['h',2],['qd',1.5],['q',1],['8d',0.75],['8',0.5],['16d',0.375],['16',0.25]];
// Smaller values are available for exact decomposition without adding toolbar buttons.
export const NOTATION_RHYTHMS = [...RHYTHMS,['32d',0.1875],['32',0.125],['64d',0.09375],['64',0.0625],['128d',0.046875],['128',0.03125],['256d',0.0234375],['256',0.015625]];

// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiCarolFixture.mjs
// This module creates an original disposable two-track cello study with standard timed MIDI lyric events for acceptance tests.
import { createCelloStudyFixture } from './MidiMultiFixture.mjs';
import { parseMidiDocument, serializeMidiDocument } from './MidiDocument.mjs';
import { createMidiHistory } from './MidiHistory.mjs';
export function createCarolFixture() {
  const doc=parseMidiDocument(createCelloStudyFixture()), history=createMidiHistory(doc);
  for (const [track,tick,text] of [[0,0,'Winter'],[0,96,'can-'],[0,288,'dles,'],[0,384,'glow!'],[0,672,'gently'],[0,1344,'wonderfully'],[1,0,'Sing'],[1,768,'peace.']]) history.setLyric(doc.tracks[track],null,tick,text);
  return serializeMidiDocument(doc);
}

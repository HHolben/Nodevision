// Contextual MIDI tools delegate their state to the foreground editor instance.
import { notifyContextualCursorFamilyChanged } from '../ContextualCursorFamilyRegistry.mjs';
const valid=new Set(['midi-compose','midi-range','midi-lyrics']);
export function createCursorFamilyProvider(){return {
  id:'midi-cursor-tools',withContext(context){return {...this,context};},
  getTools(){return [{id:'midi-compose',label:'Music Composition',glyph:'♪',description:'Place the music caret and edit notes and rests.'},{id:'midi-range',label:'Musical Range',glyph:'▭',description:'Select a time interval across staffs. Hold Shift while dragging for single-tick precision.'},{id:'midi-lyrics',label:'Lyrics Editor',glyph:'T',description:'Click a lyric or its row to place a text caret and edit syllables.'}];},
  getActiveToolId(){const tool=this.context?.source?.getSelectedTool?.() || globalThis.window?.NodevisionMIDITools?.getMouseTool?.();return valid.has(tool)?tool:'midi-compose';},
  getFallbackToolId(){return 'midi-compose';},
  activateTool(tool){if(!valid.has(tool))return false;const source=this.context?.source;if(source?.activateTool){if(source.activateTool(tool)===false)return false;}else if(!globalThis.window?.NodevisionMIDITools?.setMouseTool?.(tool))return false;notifyContextualCursorFamilyChanged({providerId:'midi-cursor-tools',toolId:tool});return true;}
};}

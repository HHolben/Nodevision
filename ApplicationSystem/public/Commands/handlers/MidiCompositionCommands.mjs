// Nodevision/ApplicationSystem/public/Commands/handlers/MidiCompositionCommands.mjs
// This module routes the shared MIDI composition mode command to the active graphical editor. The editor retains ownership of the mode and the command does not modify its document.
export function toggleMidiCompositionMode() {
  const tools = globalThis.window?.NodevisionMIDITools;
  if (!tools?.isActive?.() || !tools.setCompositionMode) return false;
  return tools.setCompositionMode(tools.getCompositionMode() === 'rest' ? 'note' : 'rest');
}
export function toggleMidiDot() {
  const tools=globalThis.window?.NodevisionMIDITools;
  if(!tools?.isActive?.() || !tools.setEntryDuration)return false;
  const value=tools.getEntryDuration?.();if(!value)return false;
  tools.setEntryDuration(value.endsWith('d') ? value.slice(0,-1) : value+'d');return true;
}
export function toggleMidiSlur() {
  const tools=globalThis.window?.NodevisionMIDITools;
  return Boolean(tools?.isActive?.() && tools.slurSelection?.());
}
const run = name => {const tools=globalThis.window?.NodevisionMIDITools;return Boolean(tools?.isActive?.() && tools[name]?.());};
export const eraseMidiForward=()=>run('eraseForward');
export const eraseMidiBackward=()=>run('eraseBackward');
export const removeMidiTimeForward=()=>run('removeTimeForward');
export const removeMidiTimeBackward=()=>run('removeTimeBackward');
export const moveMidiNoteUp=()=>run('moveSelectedNotesUp');
export const moveMidiNoteDown=()=>run('moveSelectedNotesDown');
const selectTool=tool=>{const tools=globalThis.window?.NodevisionMIDITools;return Boolean(tools?.isActive?.() && tools.setMouseTool?.(tool));};
export const selectMidiCompositionTool=()=>selectTool('midi-compose');
export const selectMidiRangeTool=()=>selectTool('midi-range');
export const selectMidiLyricsTool=()=>selectTool('midi-lyrics');

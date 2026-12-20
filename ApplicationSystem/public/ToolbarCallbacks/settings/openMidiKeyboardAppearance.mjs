// Nodevision/ApplicationSystem/public/ToolbarCallbacks/settings/openMidiKeyboardAppearance.mjs
// This module opens the MIDI virtual keyboard appearance settings from Nodevision's Settings menu. It retains the current workspace so preference changes can be previewed on an open keyboard.
import { openMidiKeyboardAppearance } from '../../Settings/MidiKeyboardAppearancePanel.mjs';
export default function openMidiKeyboardAppearanceSettings() { return openMidiKeyboardAppearance(); }

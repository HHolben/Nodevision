// Nodevision/ApplicationSystem/public/Commands/CommandDefinitions.mjs
// This module declares shared Nodevision command metadata consumed by the console, Session editor, and Session runtime.

const arg = (name, type = "string", options = {}) => ({ name, type, ...options });

import { HTML_FORM_INSERT_COMMANDS } from './HtmlFormCommandDefinitions.mjs';
import { TRANSFORM_COMMANDS } from './TransformCommandDefinitions.mjs';
import { WORKSPACE_COMMANDS } from './WorkspaceCommandDefinitions.mjs';

export const NODEVISION_SHARED_COMMANDS = Object.freeze([
  { id: 'wav.playSignal', category: 'View', label: 'Play Signal', description: 'Open playback controls for the active WAV editor.', sessionSafe: false, arguments: [], locations: ['View > Play Signal'] },
  ...['run', 'pause', 'step', 'stop', 'reset', 'preview', 'verify'].map(action => ({ id:`iot.${action}`, category:'IoT', label:`IoT ${action}`, description:`${action} the active IoT simulation or document.`, sessionSafe:false, arguments:[] })),
  ...[['compile','Compile'],['flash','Flash'],['serialMonitor','Serial Monitor']].map(([action,label]) => ({ id:`arduino.${action}`, category:'Run', label, description:`${label} the active Arduino firmware.`, sessionSafe:false, arguments:[], locations:[`Run > ${label}`] })),
  ...[['openLogic','Logic Editor'], ['openWeb','Graphical Editor'], ['openSource','Source Editor']].map(([action, label]) => ({ id:`arduino.${action}`, category:'Edit', label, description:`Open the Arduino ${label}.`, sessionSafe:false, arguments:[], locations:[`Edit > ${label}`] })),
  ...[['openLayers','Arduino Layers'], ['openProperties','Arduino Properties']].map(([action,label]) => ({ id:`arduino.${action}`, category:'View', label, description:`Open ${label} for the current document.`, sessionSafe:false, arguments:[], locations:[`View > ${label}`] })),
  { id:'iot.insertWebpage', category:'Insert', label:'Webpage', description:'Add a hosted webpage to an Arduino sketch.', sessionSafe:false, arguments:[], locations:['Insert > Webpage'] },
  { id:'iot.insertButton', category:'Insert', label:'Button', description:'Insert a bound Arduino webpage button.', sessionSafe:false, arguments:[], locations:['Insert > Button'] },
  { id:'iot.insertDisplay', category:'Insert', label:'Variable Display', description:'Insert a bound Arduino webpage variable display.', sessionSafe:false, arguments:[], locations:['Insert > Variable Display'] },
  { id:'iot.insertNumberInput', category:'Insert', label:'Number Input', description:'Insert a bound numeric Arduino webpage input.', sessionSafe:false, arguments:[], locations:['Insert > Number Input'] },
  { id:'iot.insertSlider', category:'Insert', label:'Slider', description:'Insert a bound numeric Arduino webpage slider.', sessionSafe:false, arguments:[], locations:['Insert > Slider'] },
  ...WORKSPACE_COMMANDS,
  ...TRANSFORM_COMMANDS,
  { id: 'midi.composition.toggleMode', category: 'MIDI', label: 'Toggle Note/Rest mode', description: 'Switch the active MIDI editor between note and rest composition modes.', sessionSafe: false, arguments: [], locations: ['MIDI Keyboard > Note/Rest mode'] },
  { id: 'midi.composition.toggleDot', category: 'MIDI', label: 'Toggle dotted duration', description: 'Toggle the dot on the active MIDI duration.', sessionSafe: false, arguments: [], locations: ['MIDI Keyboard > Duration'] },
  { id: 'midi.composition.toggleSlur', category: 'MIDI', label: 'Slur selected notes', description: 'Add or remove a slur between two selected notes.', sessionSafe: false, arguments: [], locations: ['MIDI Keyboard > Duration'] },
  { id:'midi.erase.forward', category:'MIDI', label:'Erase next musical event', defaultShortcut:'Delete', description:'Replace selected notes or the next event with silence.', sessionSafe:false, arguments:[], locations:['MIDI editor'] },
  { id:'midi.erase.backward', category:'MIDI', label:'Erase previous musical event', defaultShortcut:'Backspace', description:'Replace selected notes or the previous event with silence.', sessionSafe:false, arguments:[], locations:['MIDI editor'] },
  { id:'midi.removeTime.forward', category:'MIDI', label:'Remove next musical time', defaultShortcut:'Shift+Delete', description:'Remove the selected or next interval in the active track.', sessionSafe:false, arguments:[], locations:['MIDI editor'] },
  { id:'midi.removeTime.backward', category:'MIDI', label:'Remove previous musical time', defaultShortcut:'Shift+Backspace', description:'Remove the selected or previous interval in the active track.', sessionSafe:false, arguments:[], locations:['MIDI editor'] },
  { id:'midi.note.up', category:'MIDI', label:'Move selected notes up a staff position', defaultShortcut:'ArrowUp', description:'Move selected MIDI notes to the next diatonic staff position.', sessionSafe:false, arguments:[], locations:['MIDI editor'] },
  { id:'midi.note.down', category:'MIDI', label:'Move selected notes down a staff position', defaultShortcut:'ArrowDown', description:'Move selected MIDI notes to the previous diatonic staff position.', sessionSafe:false, arguments:[], locations:['MIDI editor'] },
  { id:'midi.tool.composition', category:'MIDI', label:'Music Composition tool', description:'Activate individual note and rest editing.', sessionSafe:false, arguments:[], locations:['Cursor > Music Composition'] },
  { id:'midi.tool.range', category:'MIDI', label:'Musical Range tool', description:'Select and edit intervals across one or more MIDI tracks.', sessionSafe:false, arguments:[], locations:['Cursor > Musical Range'] },
  { id:'midi.tool.lyrics', category:'MIDI', label:'Lyrics Editor tool', description:'Place a text caret in the MIDI score lyrics.', sessionSafe:false, arguments:[], locations:['Cursor > Lyrics Editor'] },
  { id: "editor.insert.iframe", category: "Insert", label: "Insert iframe", description: "Open the shared Notebook/Internet iframe media form in HTML, PHP or a virtual world.", sessionSafe: false, arguments: [] },
  { id: "terrain.representation", category: "World", label: "Terrain Representation", description: "List generated terrains or set voxel/polygonal representation for a terrain instance.", sessionSafe: false, arguments: [arg("mode", "string", {default:"list"}),arg("id", "string", {default:""})] },
  { id: "construction.edit", category: "World", label: "Edit Construction", description: "Edit Construction in the focused construction context; world Save remains separate.", sessionSafe: false, arguments: [arg("options", "any", {default:{}})] },
  { id: "construction.edit-source", category: "World", label: "Edit Construction Source", description: "Edit Construction Source in the focused construction context; world Save remains separate.", sessionSafe: false, arguments: [arg("options", "any", {default:{}})] },
  { id: "construction.make-unique", category: "World", label: "Make Construction Unique", description: "Make Construction Unique in the focused construction context; world Save remains separate.", sessionSafe: false, arguments: [arg("options", "any", {default:{}})] },
  { id: "construction.save", category: "World", label: "Save Construction", description: "Save Construction in the focused construction context; world Save remains separate.", sessionSafe: false, arguments: [arg("options", "any", {default:{}})] },
  { id: "construction.discard", category: "World", label: "Discard Construction Changes", description: "Discard Construction Changes in the focused construction context; world Save remains separate.", sessionSafe: false, arguments: [arg("options", "any", {default:{}})] },
  { id: "construction.exit", category: "World", label: "Exit Construction Editing", description: "Exit Construction Editing in the focused construction context; world Save remains separate.", sessionSafe: false, arguments: [arg("options", "any", {default:{}})] },
  { id: "construction.status", category: "World", label: "Construction Editing Status", description: "Construction Editing Status in the focused construction context; world Save remains separate.", sessionSafe: false, arguments: [arg("options", "any", {default:{}})] },
  { id: "construction.capture", category: "World", label: "Save as Construction", description: "Select a region, set bounds, preview, confirm or cancel capture of effective world voxels into linked construction assets.", sessionSafe: false, arguments: [arg("action", "string", {default:"select"}),arg("options", "any", {default:{}})] },
  { id: "voxel.session", category: "World", label: "Temporary voxel editing", description: "Select add, brush, erase, paint, pick or revert; settings, clear, count, edit and revert-cell operate on temporary world voxels.", sessionSafe: false, arguments: [arg("action", "string", {default:"count"}),arg("options", "any", {default:{}})] },
  { id: "path.world", category: "World", label: "Physical Path", description: "Activate, configure, finish, cancel, create, update, extend, delete or toggle clearance-preview for a physical world path.", sessionSafe: false, arguments: [arg("action", "string", {default:"activate"}),arg("options", "any", {default:{}})] },
  { id: "model.insert", category: "Model", label: "Insert 3D Model", description: "Open shared Notebook, local file and Download selection for the active editor.", sessionSafe: false, arguments: [] },
  { id: "voxel.execute", category: "Voxel", label: "Voxel document action", description: "Run a GOX action on the active document; action parameters are listed in the voxel command form.", sessionSafe: false, arguments: [arg("action", "string", { required: true }), arg("parameters", "any", { default: {} })] },
  { id: "voxel.world", category: "Voxel", label: "Goxel Model world tool", description: "Choose/place/settings/commit/cancel/inventory/select/transform/duplicate/delete/edit-source/reload GOX instances.", sessionSafe: false, arguments: [arg("action", "string", { default: "choose" }), arg("options", "any", { default: {} })] },
  { id: "model.world", category: "Model", label: "3D Model world tool", description: "Choose/place/settings/commit/cancel/inventory/select/transform/duplicate/delete/edit-source/reload GLTF, GLB and GOX instances.", sessionSafe: false, arguments: [arg("action", "string", { default: "choose" }), arg("options", "any", { default: {} })] },
  { id: "voxel.place", category: "Voxel", label: "Place GOX artwork", description: "Reference Notebook GOX artwork in the active world, with optional position, rotation and scale.", sessionSafe: false, arguments: [arg("path", "notebookPath", { required: true }), arg("options", "any", { default: {} })] },
  { id: "bridging.open", category: "Session", label: "Focus Session — Bridging", description: "Write toward a net word-growth goal or countdown in the HTML graphical editor.", sessionSafe: true, arguments: [], returns: "status", events: ["session.bridging.finished"] },
  { id: "templatePopulator.open", category: "Session", label: "Open Template Populator", description: "Assign images to document template placeholders.", sessionSafe: true, arguments: [], returns: "status", events: ["session.templatePopulator.finished"] },
  {
    id: "speech.speak", category: "Speech", label: "Speak Text",
    description: "Speak text through the selected Nodevision speech provider.", sessionSafe: true,
    arguments: [arg("text", "string", { required: true })], returns: "status",
    events: ["speech.started", "speech.boundary", "speech.finished", "speech.cancelled", "speech.error"],
  },
  {
    id: "speech.stop", category: "Speech", label: "Stop Speech",
    description: "Cancel active speech through the selected Nodevision speech provider.", sessionSafe: true,
    arguments: [], returns: "status", events: ["speech.cancelled"],
  },
  {
    id: "speech.pause", category: "Speech", label: "Pause Speech",
    description: "Pause active speech when the selected provider supports it.", sessionSafe: true,
    arguments: [], returns: "status", events: ["speech.paused"],
  },
  {
    id: "speech.resume", category: "Speech", label: "Resume Speech",
    description: "Resume active speech when the selected provider supports it.", sessionSafe: true,
    arguments: [], returns: "status", events: ["speech.resumed"],
  },
  {
    id: "speech.setRate", category: "Speech", label: "Set Speech Rate",
    description: "Set the normalized rate used for later Nodevision speech.", sessionSafe: true,
    arguments: [arg("rate", "number", { required: true })], returns: "status",
  },
  {
    id: "console.open", category: "Console", label: "Open Nodevision Console",
    description: "Open the existing floating browser-context Nodevision Console.", sessionSafe: true,
    arguments: [], returns: "status",
  },
  {
    id: "session.emit", category: "Session", label: "Emit Session Event",
    description: "Emit a local serializable Session event for waits and tests.", sessionSafe: true,
    arguments: [arg("eventName", "string", { required: true }), arg("detail", "any")], returns: "status",
  },
  {
    id: "session.quit", category: "Session", label: "Quit Session",
    description: "Stop the active Session through the runtime cancellation path.", sessionSafe: true,
    arguments: [], returns: "status", events: ["session.quit"],
  },
  {
    id: "htmlDraftFocus.open", category: "Session", label: "Open HTML Draft Focus",
    description: "Open the existing locked HTML drafting Session surface.", sessionSafe: true,
    arguments: [], returns: "status", events: ["htmlDraftFocus.finished"],
  },
  {
    id: "uppercaseHandwriting.open", category: "Session", label: "Open Uppercase Handwriting",
    description: "Recognize one handwritten capital letter locally.", sessionSafe: true,
    arguments: [], returns: "status", events: ["uppercaseHandwriting.finished"],
  },
  {
    id: "sketchFocus.open", category: "Session", label: "Open Sketch Focus",
    description: "Open the full-screen graphite sketching Session surface.", sessionSafe: true,
    arguments: [], returns: "status", events: ["sketchFocus.finished"],
  },
  {
    id: "solderAnalysis.open", category: "Session", label: "Solder Joint Area Analysis",
    description: "Measure solder joints and voids in original JPEG pixels.", sessionSafe: true,
    arguments: [], returns: "status", events: ["session.solderAnalysis.finished"],
  },
  {
    id: "imageStitcher.open", category: "Session", label: "Open Image Stitcher",
    description: "Open the landmark-based image stitching Session surface.", sessionSafe: true,
    arguments: [], returns: "status", events: ["session.imageStitcher.finished"],
  },
  {
    id: "sectionals.update", category: "Aviation", label: "Update FAA Sectional Maps",
    description: "Run the configured FAA Sectional GeoTIFF update job.", sessionSafe: true,
    arguments: [], returns: "object",
  },
  {
    id: "sandbox.open", category: "Session", label: "Open Sandbox", sessionSafe: true,
    description: "Open the current HTML world in Sandbox Build or Play.",
    arguments: [arg("mode", "enum", { required: true, values: ["build", "play"] })],
    returns: "status", events: ["sandbox.finished"],
  },
  ...HTML_FORM_INSERT_COMMANDS,
]);

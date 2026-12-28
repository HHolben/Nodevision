// Nodevision/ApplicationSystem/public/Commands/NodevisionCommandRegistry.mjs
// This module provides the authoritative shared Nodevision command registry and metadata discovery helpers.

import { NODEVISION_SHARED_COMMANDS } from "./CommandDefinitions.mjs";

const definitions = new Map(NODEVISION_SHARED_COMMANDS.map((entry) => [entry.id, { ...entry }]));
const handlers = new Map();

const load = (path, exportName) => async () => (await import(path))[exportName];
const BUILTIN_HANDLER_LOADERS = Object.freeze({
  'arduino.compile': load('./handlers/ArduinoRunCommands.mjs', 'arduinoRunCommand'),
  'arduino.flash': load('./handlers/ArduinoRunCommands.mjs', 'arduinoRunCommand'),
  'arduino.serialMonitor': load('./handlers/ArduinoRunCommands.mjs', 'arduinoRunCommand'),
  'arduino.openLogic': load('./handlers/ArduinoEditorCommands.mjs', 'openArduinoEditorCommand'),
  'arduino.openWeb': load('./handlers/ArduinoEditorCommands.mjs', 'openArduinoEditorCommand'),
  'arduino.openSource': load('./handlers/ArduinoEditorCommands.mjs', 'openArduinoEditorCommand'),
  'arduino.openLayers': load('./handlers/ArduinoEditorCommands.mjs', 'openArduinoInspectorCommand'),
  'arduino.openProperties': load('./handlers/ArduinoEditorCommands.mjs', 'openArduinoInspectorCommand'),
  'wav.playSignal': load('../ToolbarCallbacks/view/wavPlaySignal.mjs', 'default'),
  'iot.insertWebpage': load('./handlers/IoTCommands.mjs', 'insertWebpageCommand'),
  'iot.insertButton': load('./handlers/IoTCommands.mjs', 'iotCommand'),
  'iot.insertDisplay': load('./handlers/IoTCommands.mjs', 'iotCommand'),
  'iot.insertNumberInput': load('./handlers/IoTCommands.mjs', 'iotCommand'),
  'iot.insertSlider': load('./handlers/IoTCommands.mjs', 'iotCommand'),
  "iot.run": load("./handlers/IoTCommands.mjs", "iotCommand"),
  "iot.pause": load("./handlers/IoTCommands.mjs", "iotCommand"),
  "iot.step": load("./handlers/IoTCommands.mjs", "iotCommand"),
  "iot.stop": load("./handlers/IoTCommands.mjs", "iotCommand"),
  "iot.reset": load("./handlers/IoTCommands.mjs", "iotCommand"),
  "iot.preview": load("./handlers/IoTCommands.mjs", "iotCommand"),
  "iot.verify": load("./handlers/IoTCommands.mjs", "iotCommand"),
  "transform.grab": load("./handlers/TransformCommands.mjs", "transformCommand"),
  "midi.composition.toggleMode": load("./handlers/MidiCompositionCommands.mjs", "toggleMidiCompositionMode"),
  "midi.composition.toggleDot": load("./handlers/MidiCompositionCommands.mjs", "toggleMidiDot"),
  "midi.composition.toggleSlur": load("./handlers/MidiCompositionCommands.mjs", "toggleMidiSlur"),
  "midi.erase.forward": load("./handlers/MidiCompositionCommands.mjs", "eraseMidiForward"),
  "midi.erase.backward": load("./handlers/MidiCompositionCommands.mjs", "eraseMidiBackward"),
  "midi.removeTime.forward": load("./handlers/MidiCompositionCommands.mjs", "removeMidiTimeForward"),
  "midi.removeTime.backward": load("./handlers/MidiCompositionCommands.mjs", "removeMidiTimeBackward"),
  "midi.note.up": load("./handlers/MidiCompositionCommands.mjs", "moveMidiNoteUp"),
  "midi.note.down": load("./handlers/MidiCompositionCommands.mjs", "moveMidiNoteDown"),
  "midi.tool.composition": load("./handlers/MidiCompositionCommands.mjs", "selectMidiCompositionTool"),
  "midi.tool.range": load("./handlers/MidiCompositionCommands.mjs", "selectMidiRangeTool"),
  "midi.tool.lyrics": load("./handlers/MidiCompositionCommands.mjs", "selectMidiLyricsTool"),
  "transform.rotate": load("./handlers/TransformCommands.mjs", "transformCommand"),
  "transform.scale": load("./handlers/TransformCommands.mjs", "transformCommand"),
  "transform.confirm": load("./handlers/TransformCommands.mjs", "transformCommand"),
  "transform.cancel": load("./handlers/TransformCommands.mjs", "transformCommand"),
  "transform.axisX": load("./handlers/TransformCommands.mjs", "transformCommand"),
  "transform.axisY": load("./handlers/TransformCommands.mjs", "transformCommand"),
  "transform.axisZ": load("./handlers/TransformCommands.mjs", "transformCommand"),
  "editor.insert.iframe": load("../ToolbarJSONfiles/insertMediaIframe.mjs", "openIframeInsertion"),
  "construction.edit": load("../MetaWorld/ConstructionEditing/Command.mjs", "constructionEdit"),
  "construction.edit-source": load("../MetaWorld/ConstructionEditing/Command.mjs", "constructionEditSource"),
  "construction.make-unique": load("../MetaWorld/ConstructionEditing/Command.mjs", "constructionMakeUnique"),
  "construction.save": load("../MetaWorld/ConstructionEditing/Command.mjs", "constructionSave"),
  "construction.discard": load("../MetaWorld/ConstructionEditing/Command.mjs", "constructionDiscard"),
  "construction.exit": load("../MetaWorld/ConstructionEditing/Command.mjs", "constructionExit"),
  "construction.status": load("../MetaWorld/ConstructionEditing/Command.mjs", "constructionStatus"),
  "construction.capture": load("../MetaWorld/ConstructionCapture/Tool.mjs", "constructionCaptureCommand"),
  "voxel.session": load("../MetaWorld/SessionVoxels/Command.mjs", "sessionVoxelCommand"),
  "voxel.execute": load("../Voxels/GoxCommands.mjs", "executeVoxelCommand"),
  "terrain.representation": load("../MetaWorld/TerrainRepresentation/Command.mjs", "terrainRepresentationCommand"),
  "path.world": load("../MetaWorld/Paths/PathTool.mjs", "pathCommand"),
  "model.insert": load("../ToolbarJSONfiles/insert3DModelWidget.mjs", "openModelInsertion"),
  "model.world": load("../Models/ModelWorldCommands.mjs", "modelWorldCommand"),
  "voxel.world": load("../Voxels/GoxWorldCommands.mjs", "goxWorldCommand"),
  "voxel.place": load("../Voxels/GoxCommands.mjs", "placeVoxelCommand"),
  "overlay.open": load("./handlers/OverlayCommands.mjs", "openOverlayCommand"),
  "overlay.show": load("./handlers/OverlayCommands.mjs", "showOverlayCommand"),
  "overlay.close": load("./handlers/OverlayCommands.mjs", "closeOverlayCommand"),
  "overlay.clear": load("./handlers/OverlayCommands.mjs", "closeOverlayCommand"),
  "overlay.setContent": load("./handlers/OverlayCommands.mjs", "setOverlayContentCommand"),
  "overlay.getInput": load("./handlers/OverlayCommands.mjs", "getOverlayInputCommand"),
  "panel.open": load("./handlers/PanelCommands.mjs", "openPanelCommand"),
  "panel.close": load("./handlers/PanelCommands.mjs", "closePanelCommand"),
  "panel.focus": load("./handlers/PanelCommands.mjs", "focusPanelCommand"),
  "viewer.open": load("./handlers/ViewerCommands.mjs", "openViewerCommand"),
  "viewer.currentFile": load("./handlers/ViewerCommands.mjs", "currentViewerFileCommand"),
  "viewer.close": load("./handlers/ViewerCommands.mjs", "closeViewerCommand"),
  "editor.open": load("./handlers/EditorCommands.mjs", "openEditorCommand"),
  "editor.save": load("./handlers/EditorCommands.mjs", "saveEditorCommand"),
  "editor.currentFile": load("./handlers/EditorCommands.mjs", "currentEditorFileCommand"),
  "editor.getContent": load("./handlers/EditorCommands.mjs", "getEditorContentCommand"),
  "editor.setContent": load("./handlers/EditorCommands.mjs", "setEditorContentCommand"),
  "file.read": load("./handlers/FileCommands.mjs", "readFileCommand"),
  "file.save": load("./handlers/FileCommands.mjs", "saveFileCommand"),
  "file.create": load("./handlers/FileCommands.mjs", "createFileCommand"),
  "speech.speak": load("./handlers/SpeechCommands.mjs", "speakCommand"),
  "speech.stop": load("./handlers/SpeechCommands.mjs", "stopSpeechCommand"),
  "speech.pause": load("./handlers/SpeechCommands.mjs", "pauseSpeechCommand"),
  "speech.resume": load("./handlers/SpeechCommands.mjs", "resumeSpeechCommand"),
  "speech.setRate": load("./handlers/SpeechCommands.mjs", "setSpeechRateCommand"),
  "console.open": load("./handlers/SystemCommands.mjs", "openConsoleCommand"),
  "session.emit": load("./handlers/SystemCommands.mjs", "emitSessionEventCommand"),
  "session.quit": load("./handlers/SystemCommands.mjs", "quitSessionCommand"),
  "bridging.open": load("./handlers/SystemCommands.mjs", "openBridgingCommand"),
  "htmlDraftFocus.open": load("./handlers/SystemCommands.mjs", "openHtmlDraftFocusCommand"),
  "sandbox.open": load("./handlers/SystemCommands.mjs", "openSandboxCommand"),
  "uppercaseHandwriting.open": load("./handlers/SystemCommands.mjs", "openUppercaseHandwritingCommand"),
  "sketchFocus.open": load("./handlers/SystemCommands.mjs", "openSketchFocusCommand"),
  "templatePopulator.open": load("./handlers/SystemCommands.mjs", "openTemplatePopulatorCommand"),
  "solderAnalysis.open": load("./handlers/SystemCommands.mjs", "openSolderAnalysisCommand"),
  "imageStitcher.open": load("./handlers/SystemCommands.mjs", "openImageStitcherCommand"),
  "sectionals.update": load("./handlers/SystemCommands.mjs", "updateSectionalsCommand"),
});

const HTML_FORM_INSERT_PREFIX = "editor.insert.form.";

function cloneArgument(arg) {
  return typeof arg === "string" ? { name: arg, type: "any" } : { ...arg };
}

function clone(entry) {
  return { ...entry, arguments: (entry.arguments || []).map(cloneArgument), events: [...(entry.events || [])] };
}

function sampleArg(arg = {}) {
  if (arg.type === "number") return "1";
  if (arg.type === "boolean") return "true";
  if (arg.type === "notebookPath") return '"path/to/file"';
  if (arg.type === "any") return "null";
  return `"${arg.name || "value"}"`;
}

export function registerNodevisionCommand(definition, handler) {
  if (!definition?.id) throw new Error("Command definitions require an id.");
  definitions.set(definition.id, { ...definition });
  if (handler) handlers.set(definition.id, handler);
}

export function getNodevisionCommandDefinition(commandId) {
  const found = definitions.get(String(commandId || ""));
  return found ? clone(found) : null;
}

export function getNodevisionCommandDefinitions(options = {}) {
  const commands = [...definitions.values()].map(clone);
  return options.sessionSafeOnly ? commands.filter((entry) => entry.sessionSafe === true) : commands;
}

export function getSessionSafeCommandDefinitions() {
  return getNodevisionCommandDefinitions({ sessionSafeOnly: true });
}

export function commandToConsoleSnippet(definition) {
  if (definition.consoleCommand) return definition.consoleCommand;
  const args = (definition.arguments || []).filter((arg) => arg.required).map(sampleArg).join(", ");
  return `import("/Commands/NodevisionCommandDispatcher.mjs").then((m) => m.dispatchNodevisionCommand("${definition.id}", [${args}], { source: "console" }))`;
}

export function getConsoleCommandDefinitions() {
  return getNodevisionCommandDefinitions().map((entry) => ({ ...entry, consoleCommand: commandToConsoleSnippet(entry) }));
}

export function searchNodevisionCommands(query = "", options = {}) {
  const terms = String(query || "").toLowerCase().split(/\s+/).filter(Boolean);
  const commands = getNodevisionCommandDefinitions(options);
  if (!terms.length) return commands;
  return commands.filter((entry) => {
    const text = [entry.id, entry.category, entry.label, entry.description].join(" ").toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

export async function getNodevisionCommandHandler(commandId) {
  const id = String(commandId || "");
  if (handlers.has(id)) return handlers.get(id);
  if (id.startsWith(HTML_FORM_INSERT_PREFIX)) {
    const handler = await load("./handlers/HtmlInsertCommands.mjs", "insertHtmlFormElementCommand")();
    handlers.set(id, handler);
    return handler;
  }
  const loader = BUILTIN_HANDLER_LOADERS[id];
  if (!loader) return null;
  const handler = await loader();
  handlers.set(id, handler);
  return handler;
}

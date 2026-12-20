// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiEditorHostContext.mjs
// This module activates and deactivates a MIDI editor host within the workspace. It preserves per-document state, cancels pending interaction, and publishes the active editor without eagerly rebuilding toolbar dropdowns.
import { measureMidiActivation } from '/panels/midiActivationProfile.mjs';
import { updateToolbarState } from '/panels/createToolbar.mjs';

// Bind the workspace lifecycle to the exact host and load generation that created it.
export function createMidiEditorHostContext(context, { wrapper, generation, midiTools }, actions) {
  const {
    isActiveInstance, setActiveInstance, getNeedsForegroundLayout, setNeedsForegroundLayout,
    invalidateNoteSystems, stopPlayback, stopNotePreview, publishMidiLayers,
    handleMIDIAction, getEditorMIDI, saveMIDIFile, renderSheetMusic,
    renderVisibleSystems, updateInsertionCursor, syncMIDIToolbarState,
  } = actions;
  return {
    isActive: () => isActiveInstance() && context.midiRoot === wrapper && generation === context.midiRenderGeneration,
    isDirty: () => Boolean(context.midiHistory?.dirty),
    deactivate: () => {
      if (!isActiveInstance()) return;
      if (!context.midiDocument) setNeedsForegroundLayout(true);
      if (context.dragRenderFrame !== null) window.cancelAnimationFrame(context.dragRenderFrame);
      context.dragRenderFrame = null;
      context.pendingDragMidi = null;
      if (context.dragState) {
        const indices = context.dragState.changed ? context.dragState.indices : null;
        for (const [index, pitch] of context.dragState.startMidis) if (context.currentNotesData[index]) context.currentNotesData[index].midi = pitch;
        context.dragState = null;
        if (indices) invalidateNoteSystems(indices);
      }
      context.marqueeState?.el?.remove?.();
      context.marqueeState = null;
      stopPlayback({ resetIndex: false, rerender: false });
      stopNotePreview();
      setActiveInstance(false);
      context.cursorElement?.remove();
      if (window.NodevisionMIDITools === midiTools) delete window.NodevisionMIDITools;
      window.dispatchEvent(new Event('nodevision-midi-context-changed'));
      publishMidiLayers();
      if (window.NodevisionState?.activeActionHandler === handleMIDIAction) {
        window.NodevisionState.activeActionHandler = null;
        if (window.NodevisionState.currentMode === "MIDIediting") updateToolbarState({ currentMode: "Default" }, { rebuildDropdowns: false });
      }
    },
    activate: (extraState = {}) => measureMidiActivation("midi:activate", () => {
      if (context.midiRoot !== wrapper || generation !== context.midiRenderGeneration) return false;
      setActiveInstance(true);
      window.getEditorMIDI = getEditorMIDI;
      window.saveMIDIFile = saveMIDIFile;
      window.NodevisionMIDITools = midiTools;
      window.dispatchEvent(new Event('nodevision-midi-context-changed'));
      if (getNeedsForegroundLayout() && context.midiDocument) {
        const hostWidth = context.rendererDiv?.parentElement?.clientWidth || context.midiRoot.clientWidth || 800;
        if (Math.max(360, hostWidth - 24) !== context.scoreWidth) renderSheetMusic();
        else renderVisibleSystems();
      }
      setNeedsForegroundLayout(false);
      context.midiIsDirty = Boolean(context.midiHistory?.dirty);
      updateInsertionCursor();
      syncMIDIToolbarState({ ...extraState, fileIsDirty: context.midiIsDirty });
      publishMidiLayers();
      return true;
    }),
  };
}

// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiScoreSystems.mjs
// This module mounts and invalidates only the visible MIDI notation systems for one editor. It retains the owning editor's score geometry, rendering caches, and playback highlighting while preserving viewport overscan.
import { VexFlow as VF } from '/lib/vexflow/build/esm/entry/vexflow.js';
import { visibleSystemRange, systemForNote, STAFF_GAP, STAFF_TOP } from './MidiScoreLayout.mjs';
import { vexBoundingBoxToObject } from './MidiEditorHelpers.mjs';
import { wrappedRowItems } from './MidiWrappedRests.mjs';
import { renderInteractiveSystems } from './MidiInteractiveSystemRenderer.mjs';
import { applyMidiScoreColors, tagScoreNotehead } from './MidiScoreColors.mjs';
import { drawMidiSlurs } from './MidiSlurRendering.mjs';
import { midiTupletForTicks, attachMidiTuplet } from './MidiTuplet.mjs';

// Mount visible systems and reuse the editor-owned cache for unchanged rows.
export function createMidiScoreSystems(context, actions) {
  const { scoreProfileStart, scoreProfileEnd, makeVexNote, updatePlaybackHighlight, updateInsertionCursor } = actions;
  function renderVisibleSystems(viewport = null) {
    if (!context.scoreLayout || !context.rendererDiv || !context.editorAreaDiv) return;
    if (context.wrappedLayout) { renderInteractiveSystems(context, actions, viewport); return; }
    if (context.multitrackLayout) {
      const layout = context.multitrackLayout, left = context.editorAreaDiv.scrollLeft, width = context.editorAreaDiv.clientWidth;
      const margin = Math.min(200, width / 4);
      if ((layout.renderLeft > 0 && left < layout.renderLeft + margin) ||
          (layout.renderRight < layout.width && left + width > layout.renderRight - margin)) actions.renderSheetMusic();
      return;
    }
    const renderStart = scoreProfileStart();
    const geometryStart = scoreProfileStart();
    const viewportTop = Math.max(0, viewport ? viewport.scrollTop - viewport.rendererTop : context.editorAreaDiv.scrollTop - context.rendererDiv.offsetTop);
    const viewportHeight = viewport ? viewport.height : context.editorAreaDiv.clientHeight;
    context.lastViewportHeight = viewportHeight;
    scoreProfileEnd("viewportRead", geometryStart);
    const { first, end } = visibleSystemRange(context.scoreLayout, viewportTop, viewportHeight);
    for (const [rowIndex, mounted] of context.mountedSystems) {
      if (rowIndex >= first && rowIndex <= end) continue;
      mounted.host.remove();
      context.renderedRestHitBoxes = (context.renderedRestHitBoxes || []).filter(item=>item.row!==rowIndex);
      for (const index of mounted.indices) { delete context.renderedNotes[index]; delete context.renderedNoteXs[index]; delete context.renderedNoteBoxes[index]; }
      context.mountedSystems.delete(rowIndex);
    }
    const newlyMounted = [];
    for (let rowIndex = first; rowIndex <= end; rowIndex += 1) {
      if (context.mountedSystems.has(rowIndex)) continue;
      const constructionStart = scoreProfileStart();
      const row = context.scoreLayout.systems[rowIndex];
      const host = document.createElement("div");
      host.style.cssText = `position:absolute;left:0;top:${rowIndex * STAFF_GAP}px;`;
      const mountStart = scoreProfileStart();
      context.rendererDiv.appendChild(host);
      scoreProfileEnd("domMount", mountStart, { systems: 1 });
      const renderer = new VF.Renderer(host, VF.Renderer.Backends.SVG);
      renderer.resize(context.scoreWidth, STAFF_GAP + STAFF_TOP);
      const ctx = renderer.getContext(); ctx.setFont("Arial", 10);
      const stave = new VF.Stave(10, STAFF_TOP, context.scoreStaveWidth);
      stave.addClef(context.currentClef || "treble").setContext(ctx).draw();
      if (!context.activeStave) context.activeStave = stave;
      const indices = [];
      for (let i = row.start; i < row.end; i += 1) indices.push(i);
      const items=wrappedRowItems(context.midiDocument,context.scoreTrack,context.currentNotesData,row,rowIndex===context.scoreLayout.systems.length-1);
      const tuplets=[];
      const notes = items.map(item => {
        const irregular=item.rest?.duration?.startsWith('t') ? midiTupletForTicks(context.midiDocument.division,item.rest.ticks) : null;
        const note = item.rest ? makeVexNote({rest:true,duration:irregular?.duration || item.rest.duration},-1) : makeVexNote(context.currentNotesData[item.index],item.index);
        if(irregular)tuplets.push(attachMidiTuplet(VF,note,irregular));
        if (item.index!==undefined) context.renderedNotes[item.index]=note;
        return note;
      });
      if (notes.length) {
        const voice = new VF.Voice({ num_beats: 4, beat_value: 4 }).setStrict(false).addTickables(notes);
        const formatStart = scoreProfileStart();
        new VF.Formatter().joinVoices([voice]).format([voice], context.scoreFormatWidth);
        scoreProfileEnd("format", formatStart);
        const drawStart = scoreProfileStart();
        voice.draw(ctx, stave);
        for(const tuplet of tuplets)tuplet.setContext(ctx).draw();
        const anchors=new Map(items.filter(item=>item.index!==undefined).map(item=>[context.currentNotesData[item.index].note,notes[items.indexOf(item)]]));
        const firstTick=rowIndex===0?0:context.currentNotesData[row.start]?.note.on.tick ?? 0;
        const lastTick=context.currentNotesData[row.end]?.note.on.tick ?? (context.scoreTrack?.endEvent?.tick ?? 0)+1;
        drawMidiSlurs(context.midiDocument,context.scoreTrack,stave,ctx,VF,anchors,firstTick,lastTick);
        scoreProfileEnd("svgDraw", drawStart);
        const hitBoxStart = scoreProfileStart();
        for (let j = 0; j < notes.length; j += 1) {
          const item=items[j], box = vexBoundingBoxToObject(notes[j].getBoundingBox?.());
          const translated=box && {...box,y:box.y+rowIndex*STAFF_GAP};
          if (item.rest && translated) {
            const element=notes[j].getSVGElement?.(); element?.setAttribute('data-midi-rest-id',String(item.rest.id)); element?.setAttribute('data-midi-rest-tick',String(item.rest.tick)); element?.setAttribute('data-midi-rest-track',String(context.scoreTrack.index)); element?.setAttribute('data-midi-rest-duration',item.rest.duration);
            (context.renderedRestHitBoxes ||= []).push({rest:item.rest,box:translated,visual:notes[j],row:rowIndex});
          }
          if (item.index!==undefined) { tagScoreNotehead(notes[j],0,context.currentNotesData[item.index]?.midi); context.renderedNoteXs[item.index] = Number(notes[j].getAbsoluteX?.() || 0); context.renderedNoteBoxes[item.index] = translated; }
        }
        scoreProfileEnd("hitBoxes", hitBoxStart, { notes: notes.length });
      }
      if (constructionStart !== null) scoreProfileEnd("systemConstructionInclusive", constructionStart, { notes: notes.length, svgElements: host.querySelectorAll("svg *").length });
      context.mountedSystems.set(rowIndex, { host, indices, staffTop: stave.getYForLine(0), staffBottom: stave.getYForLine(4) });
      newlyMounted.push(...indices);
    }
    applyMidiScoreColors(context.rendererDiv,context.midiAppearance);
    const highlightStart = scoreProfileStart();
    for (const index of newlyMounted) updatePlaybackHighlight(index);
    actions.refreshNoteHighlights?.();
    updatePlaybackHighlight(context.playbackState.activeIndex);
    scoreProfileEnd("highlight", highlightStart, { notes: newlyMounted.length });
    updateInsertionCursor();
    scoreProfileEnd("mountVisible", renderStart);
  }
  function invalidateNoteSystems(indices) {
    if (context.wrappedLayout) { context.wrappedRange = null; renderVisibleSystems(); return; }
    if (context.multitrackLayout) { actions.renderSheetMusic(); return; }
    const rows = new Set(indices.map(index => systemForNote(context.scoreLayout, index)));
    for (const row of rows) {
      const mounted = context.mountedSystems.get(row);
      if (!mounted) continue;
      mounted.host.remove();
      context.renderedRestHitBoxes = (context.renderedRestHitBoxes || []).filter(item=>item.row!==row);
      for (const index of mounted.indices) { delete context.renderedNotes[index]; delete context.renderedNoteXs[index]; delete context.renderedNoteBoxes[index]; }
      context.mountedSystems.delete(row);
    }
    renderVisibleSystems();
  }
  return { renderVisibleSystems, invalidateNoteSystems };
}

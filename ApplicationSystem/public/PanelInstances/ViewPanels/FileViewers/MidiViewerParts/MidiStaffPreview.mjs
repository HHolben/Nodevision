// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/MidiViewerParts/MidiStaffPreview.mjs
// This module builds paginated MIDI staff previews and their playback cursors for a viewer instance.
import { VexFlow as VF } from "/lib/vexflow/build/esm/entry/vexflow.js";
import { buildPolyphonicStaffPlan } from "/utils/midiStaffPreview.mjs";
import { extractNotes } from "./MidiViewerParsing.mjs";
import { renderPolyphonicStaff } from "./MidiPolyphonicStaff.mjs";
import { renderPublishedScore } from '../../../EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPublishedRenderer.mjs';
import { systemForMeasure } from '../../../EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiSystemNavigation.mjs';

export function renderSheet(input, container, playheads, pageState, rerender) {
  container.querySelector('#sheetPanel')?.remove();
  const group = document.createElement('div'); group.id = 'sheetPanel'; container.appendChild(group);
  const selected = input.viewState?.getSelectedTrack?.() ?? 'all';
  if (input.document && input.document.format < 2 && !(input.document.division & 0x8000)) {
    const width=Math.max(360,container.clientWidth || 700);
    const visibility={isVisible:track=>selected==='all' || String(track.index)===String(selected)};
    const score=document.createElement('div'); group.appendChild(score);
    const pageSize=4, requested=(pageState.scorePage || 0)*pageSize;
    const layout=renderPublishedScore(score,input.document,visibility,width,null,{start:requested,end:requested+pageSize,anchorTick:pageState.anchorTick});
    const start=layout.rangeStart; pageState.scorePage=Math.floor(start/pageSize); pageState.anchorTick=layout.systems[0]?.start;
    if (layout.totalSystems>pageSize) {
      const previous=document.createElement('button'), next=document.createElement('button'), label=document.createElement('span');
      previous.textContent='Previous systems'; previous.disabled=start===0;
      next.textContent='Next systems'; next.disabled=start+pageSize>=layout.totalSystems;
      previous.addEventListener('click',()=>{pageState.anchorTick=null;pageState.scorePage=Math.max(0,(pageState.scorePage || 0)-1);rerender();});
      next.addEventListener('click',()=>{pageState.anchorTick=null;pageState.scorePage=(pageState.scorePage || 0)+1;rerender();});
      label.textContent=` Systems ${start+1}–${Math.min(start+pageSize,layout.totalSystems)} of ${layout.totalSystems}. `;
      group.append(previous,label,next);
      const measure = document.createElement('input'), jump = document.createElement('button');
      measure.type = 'number'; measure.min = '1'; measure.step = '1'; measure.required = true; measure.max = String(layout.allSystems.at(-1).measures.at(-1).number);
      measure.setAttribute('aria-label', 'Measure number'); jump.type = 'button'; jump.textContent = 'Go to measure';
      jump.addEventListener('click', () => {
        const target = Number(measure.value);
        if (!Number.isSafeInteger(target) || target < 1 || target > Number(measure.max)) { measure.reportValidity(); return; }
        const index = systemForMeasure(layout.allSystems, target);
        if (index >= 0) { pageState.anchorTick=null;pageState.scorePage = Math.floor(index / pageSize); rerender(); }
      });
      group.append(measure, jump);
    }
    const lines=layout.systems.map((system,index)=>{
      const line=document.createElement('div'); line.style.cssText='position:absolute;top:0;width:2px;background:#00b0ff;pointer-events:none;display:none;';
      line.style.height=`${system.height}px`; score.children[index]?.appendChild(line); return line;
    });
    playheads.sheet=(tick,active=false)=>layout.systems.forEach((system,index)=>{
      const visible=active && tick>=system.start && tick<system.end;
      lines[index].style.display=visible?'block':'none';
      if (visible) lines[index].style.left=`${system.xForTick(tick)}px`;
    });
    return;
  }
  const tracks = [...new Set((input.noteRanges?.notes || []).map(note => note.track))].filter(track => selected === 'all' || String(track) === String(selected));
  if (!tracks.length) { const empty = document.createElement('p'); empty.textContent = 'This score has no notes yet.'; group.appendChild(empty); return; }
  pageState.tracks ||= new Map();
  const heads = [];
  for (const track of tracks) {
    const host = document.createElement('div'); group.appendChild(host);
    if (!pageState.tracks.has(track)) pageState.tracks.set(track, { offset:0 });
    const trackHeads = {}; heads.push(trackHeads);
    renderTrackSheet({ ...input, selectedTrack:track, clef:input.trackClefs?.[track] || 'treble' }, host, trackHeads, pageState.tracks.get(track), rerender);
  }
  playheads.sheet = (...args) => heads.forEach(head => head.sheet?.(...args));
}

function renderTrackSheet({ buffer, division, noteRanges, selectedTrack, clef }, container, playheads, pageState, rerender) {
  if (!VF || !VF.Renderer) {
    container.insertAdjacentHTML(
      'beforeend',
      `<p style="color:red;">Error: VexFlow not available.</p>`
    );
    return;
  }

  const sheetDiv = document.createElement('div');
  sheetDiv.className = 'midi-sheet-track';
  sheetDiv.style.marginTop = '1em';
  sheetDiv.style.border = '1px solid #ddd';
  sheetDiv.style.padding = '10px';
  sheetDiv.style.background = '#f7f7f7';
  sheetDiv.innerHTML = '<h3>Staff Preview (polyphonic + ties)</h3>';
  container.appendChild(sheetDiv);

  try {
    const hasRanges = Boolean(noteRanges?.notes?.length);

    if (!hasRanges) {
      sheetDiv.insertAdjacentHTML('beforeend', '<p>This score has no notes yet.</p>');
      return;
    }

    // This is a preview, not the editor score: bound VexFlow construction so a
    // large file cannot synchronously mount thousands of offscreen SVG notes.
    const selected = hasRanges ? noteRanges.notes.filter(n => selectedTrack === "all" || String(n.track) === String(selectedTrack)) : [];
    const previewLimit = 128;
    pageState.offset = Math.min(pageState.offset, Math.max(0, selected.length - 1));
    const page = selected.slice(pageState.offset, pageState.offset + previewLimit);
    const pageStartTick = Number(page[0]?.startTick) || 0;
    if (selected.length > previewLimit) {
      const controls = document.createElement('div');
      const previous = document.createElement('button');
      previous.type = 'button'; previous.textContent = 'Previous notes'; previous.disabled = pageState.offset === 0;
      previous.addEventListener('click', () => { pageState.offset = Math.max(0, pageState.offset - previewLimit); rerender(); });
      const next = document.createElement('button');
      next.type = 'button'; next.textContent = 'Next notes'; next.disabled = pageState.offset + previewLimit >= selected.length;
      next.addEventListener('click', () => { pageState.offset += previewLimit; rerender(); });
      const label = document.createElement('span');
      label.textContent = ` Notes ${pageState.offset + 1}–${pageState.offset + page.length} of ${selected.length}. `;
      controls.append(previous, label, next);
      sheetDiv.appendChild(controls);
    }
    const previewRanges = hasRanges ? { ...noteRanges, notes: page.map(note => ({ ...note, startTick: note.startTick - pageStartTick })) } : null;
    const plan = hasRanges
      ? buildPolyphonicStaffPlan(previewRanges, { track: "all", maxVoices: 6, maxItemsPerVoice: 512 })
      : null;

    const notesData = plan?.voices?.length
      ? null
      : extractNotes(buffer);

    if (!plan?.voices?.length && !notesData?.length) {
      sheetDiv.insertAdjacentHTML('beforeend', '<p>No renderable notes found.</p>');
      return;
    }

    const beats = hasRanges ? (Number(plan?.totalTicks || 0) / (Number(plan?.division) || 480)) : 0;
    const pxPerBeat = 60;
    const minWidth = container.clientWidth || 700;
    const targetWidth = Math.max(minWidth, Math.min(24000, Math.ceil(beats * pxPerBeat) + 200));
    const height = 220;

    const rendererDiv = document.createElement('div');
    rendererDiv.id = 'vf-renderer';
    rendererDiv.style.overflowX = "auto";
    rendererDiv.style.overflowY = "hidden";
    sheetDiv.appendChild(rendererDiv);

  const renderer = new VF.Renderer(rendererDiv, VF.Renderer.Backends.SVG);
  renderer.resize(targetWidth - 20, height); // will be adjusted below after wrapping
  const ctx = renderer.getContext();
  ctx.setFont('Arial', 10);

  rendererDiv.style.position = "relative";
  const sheetPlayhead = document.createElement("div");
  sheetPlayhead.style.cssText = "position:absolute;top:0;width:2px;background:#00b0ff;opacity:0.9;pointer-events:none;display:none;";
  rendererDiv.appendChild(sheetPlayhead);

  const lineHeight = 200;
  const viewWidth = container.clientWidth || rendererDiv.clientWidth || targetWidth;
  const lineWidth = Math.max(600, Math.min(1600, viewWidth - 20));

  if (plan?.voices?.length) {
    renderPolyphonicStaff({ plan, division, lineWidth, renderer, lineHeight, ctx, sheetDiv, selectedTrack, pageStartTick, sheetPlayhead, playheads, clef });
  } else {
    // Fallback to simplified (non-polyphonic) preview.
    const vfNotes = notesData.map((n) => {
        const note = new VF.StaveNote({
          clef,
          keys: n.keys,
          duration: n.duration,
        });

        const keys = Array.isArray(n.keys) ? n.keys : [];
        keys.forEach((k, idx) => {
          if (String(k).includes("#")) {
            note.addModifier(new VF.Accidental("#"), idx);
          }
        });

        return note;
      });

    const voice = new VF.Voice({ num_beats: Math.max(1, vfNotes.length), beat_value: 4 })
      .setStrict(false)
      .addTickables(vfNotes);

    const stave = new VF.Stave(10, 20, lineWidth - 20);
    stave.addClef(clef).setContext(ctx).draw();

    new VF.Formatter().joinVoices([voice]).formatToStave([voice], stave);
    voice.draw(ctx, stave);
    sheetDiv.insertAdjacentHTML(
      'beforeend',
      `<p style="font-size:0.8em;color:#666;margin-top:1em;">Fallback preview (no ties/voices).</p>`
    );

    const pxPerBeatSheet = 60;
    const sheetDivision = Number(plan?.division) || Number(division) || 480;
    const pxPerTickSheet = pxPerBeatSheet / sheetDivision;
    const syncSheetPlayhead = (tick, isActive = false) => {
      if (!isActive) {
        sheetPlayhead.style.display = "none";
        return;
      }
      const x = 10 + Math.max(0, tick) * pxPerTickSheet;
      sheetPlayhead.style.display = "block";
      sheetPlayhead.style.transform = `translateX(${x}px)`;
    };
    playheads.sheet = syncSheetPlayhead;
  }

} catch (err) {
    console.error('Error rendering sheet music:', err);
    sheetDiv.insertAdjacentHTML(
      'beforeend',
      `<p style="color:red;">Error rendering sheet music: ${err.message}</p>`
    );
  }
}


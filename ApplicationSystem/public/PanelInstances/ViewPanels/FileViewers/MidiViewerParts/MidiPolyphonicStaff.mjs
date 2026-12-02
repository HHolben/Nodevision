// Nodevision/ApplicationSystem/public/PanelInstances/ViewPanels/FileViewers/MidiViewerParts/MidiPolyphonicStaff.mjs
// This module lays out polyphonic MIDI staff lines and synchronizes their playback cursor.
import { VexFlow as VF } from "/lib/vexflow/build/esm/entry/vexflow.js";
import { midiToVexKey } from "./MidiViewerParsing.mjs";

export function renderPolyphonicStaff({ plan, division, lineWidth, renderer, lineHeight, ctx, sheetDiv, selectedTrack, pageStartTick, sheetPlayhead, playheads, clef = 'treble' }) {
  // Helper: chunk voices into lines based on available ticks per line.
  const buildLines = (voices, maxTicksPerLine, divisionTicks) => {
    const positions = voices.map(() => 0);
    const lines = [];
    while (true) {
      const allDone = positions.every((pos, i) => pos >= (voices[i]?.items?.length || 0));
      if (allDone) break;
      const lineVoices = [];
      let lineTickSpan = 0;
      voices.forEach((v, vIdx) => {
        const items = v?.items || [];
        const ties = v?.ties || [];
        const startIdx = positions[vIdx];
        let idx = startIdx;
        let consumed = 0;
        while (idx < items.length) {
          const itemTicks = Math.max(1, Number(items[idx].ticks) || divisionTicks);
          if (consumed > 0 && consumed + itemTicks > maxTicksPerLine) break;
          consumed += itemTicks;
          idx += 1;
        }
        if (idx === startIdx && idx < items.length) {
          consumed = Math.max(1, Number(items[idx].ticks) || divisionTicks);
          idx += 1;
        }
        const sliceItems = items.slice(startIdx, idx);
        const sliceTies = ties
          .filter((t) => t.from >= startIdx && t.to < idx)
          .map((t) => ({ ...t, from: t.from - startIdx, to: t.to - startIdx }));
        positions[vIdx] = idx;
        lineVoices.push({ items: sliceItems, ties: sliceTies });
        lineTickSpan = Math.max(lineTickSpan, consumed);
      });
      lines.push({ voices: lineVoices, tickLength: lineTickSpan });
    }
    return lines;
  };

    const sheetDivision = Number(plan?.division) || Number(division) || 480;
    const pxPerBeatSheet = 50;
    const pxPerTickSheetBase = pxPerBeatSheet / sheetDivision;
    const maxTicksPerLine = Math.max(sheetDivision, Math.floor((lineWidth - 40) / pxPerTickSheetBase));
    const lines = buildLines(plan.voices, maxTicksPerLine, sheetDivision);

    const totalHeight = lines.length * lineHeight + 40;
    renderer.resize(lineWidth, totalHeight);

    const lineMeta = [];
    let cumulativeTick = 0;

    lines.forEach((line, lineIdx) => {
      const y = 20 + lineIdx * lineHeight;
      const stave = new VF.Stave(10, y, lineWidth - 20);
      stave.addClef(clef).setContext(ctx).draw();

      const vfVoices = [];
      const allTies = [];

      for (let voiceIndex = 0; voiceIndex < line.voices.length; voiceIndex += 1) {
        const voicePlan = line.voices[voiceIndex];
        const stemDir = (voiceIndex % 2 === 0) ? VF.Stem.UP : VF.Stem.DOWN;

        const tickables = [];
        const noteByItemIndex = [];

        for (const item of voicePlan.items || []) {
          if (item.type === "rest") {
            const n = new VF.StaveNote({
              clef,
              keys: [{ treble:'b/4', bass:'d/3', alto:'c/4', tenor:'a/3' }[clef]],
              duration: `${item.duration}r`,
            }).setStemDirection(stemDir);
            tickables.push(n);
            noteByItemIndex.push(null);
            continue;
          }

          const keys = (item.midis || []).map(midiToVexKey);
          const note = new VF.StaveNote({
            clef,
            keys: keys.length ? keys : ["c/4"],
            duration: item.duration,
          }).setStemDirection(stemDir);

          (keys.length ? keys : ["c/4"]).forEach((k, idx) => {
            if (String(k).includes("#")) {
              note.addModifier(new VF.Accidental("#"), idx);
            }
          });

          tickables.push(note);
          noteByItemIndex.push(note);
        }

        for (const t of voicePlan.ties || []) {
          const first = noteByItemIndex[t.from];
          const last = noteByItemIndex[t.to];
          if (!first || !last) continue;
          const keyCount = Math.max(1, Math.floor(Number(t.keyCount) || 1));
          const indices = Array.from({ length: keyCount }, (_, i) => i);
          allTies.push(new VF.StaveTie({
            firstNote: first,
            lastNote: last,
            firstIndexes: indices,
            lastIndexes: indices,
          }));
        }

        const vfVoice = new VF.Voice({ num_beats: Math.max(1, tickables.length), beat_value: 4 })
          .setStrict(false)
          .addTickables(tickables);
        vfVoices.push(vfVoice);
      }

      new VF.Formatter().joinVoices(vfVoices).formatToStave(vfVoices, stave);
      vfVoices.forEach((v) => v.draw(ctx, stave));
      allTies.forEach((t) => t.setContext(ctx).draw());

      lineMeta.push({
        startTick: cumulativeTick,
        tickLength: line.tickLength || maxTicksPerLine,
        y,
      });
      cumulativeTick += line.tickLength;
    });

    sheetDiv.insertAdjacentHTML(
      'beforeend',
      `<p style="font-size:0.8em;color:#666;margin-top:1em;">Track: ${selectedTrack}. Voices: ${plan.voices.length}. (Quantized + tied)</p>`
    );

    const syncSheetPlayhead = (tick, isActive = false) => {
      if (!isActive || !lineMeta.length || tick < pageStartTick) {
        sheetPlayhead.style.display = "none";
        return;
      }
      tick -= pageStartTick;
      let lineIdx = lineMeta.findIndex((m) => tick < m.startTick + m.tickLength);
      if (lineIdx === -1) {
        sheetPlayhead.style.display = "none";
        return;
      }
      const meta = lineMeta[lineIdx];
      const localTick = Math.max(0, tick - meta.startTick);
      const pxPerTick = (lineWidth - 40) / (meta.tickLength || 1);
      const x = 10 + localTick * pxPerTick;
      const y = meta.y;
      sheetPlayhead.style.display = "block";
      sheetPlayhead.style.height = `${lineHeight - 30}px`;
      sheetPlayhead.style.transform = `translate(${x}px, ${y}px)`;
    };
    playheads.sheet = syncSheetPlayhead;
}

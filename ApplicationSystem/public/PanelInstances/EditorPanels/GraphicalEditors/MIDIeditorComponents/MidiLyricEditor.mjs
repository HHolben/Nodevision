// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiLyricEditor.mjs
// This module provides an inline lyric field on the active MIDI timeline and commits complete syllables through document history.
import { melismaForLyric } from './MidiMelisma.mjs';
import { versesForTrack } from './MidiVerses.mjs';
import { visibleLyricVerses, LYRIC_ROW_HEIGHT } from './MidiLyricRendering.mjs';
import { lyricsForTrack } from './MidiLyrics.mjs';
import { promptWorkspace } from '../../../../ui/modals/WorkspaceDialog.mjs';
export function createMidiLyricEditor(state, actions) {
  let input=null, extendButton=null, track=null, tick=0, event=null, verseId='1';
  const close=()=>{const field=input,button=extendButton;input=null;extendButton=null;field?.remove();button?.remove();};
  function positions() {
    const order=state.midiDocument.noteOrder, count=order.count(track);
    return [...new Set(order.range(track,0,count).map(note=>note.on.tick))];
  }
  function place(caret=null) {
    let staff=state.multitrackLayout?.staves.find(item=>item.track===track);
    if (!staff || !state.rendererDiv || !state.midiDocument.tracks.includes(track)) { close(); return; }
    let wrapped=state.wrappedLayout, system=wrapped?.systems[wrapped.systemForTick(tick)];
    if (wrapped && !system) { close(); return; }
    if (system && state.editorAreaDiv) {
      const top=state.rendererDiv.offsetTop+system.top+staff.top*wrapped.zoom;
      if (top<state.editorAreaDiv.scrollTop || top+120*wrapped.zoom>state.editorAreaDiv.scrollTop+state.editorAreaDiv.clientHeight) {
        state.editorAreaDiv.scrollTop=Math.max(0,top-20); actions.renderSheetMusic();
        wrapped=state.wrappedLayout; system=wrapped?.systems[wrapped.systemForTick(tick)]; staff=wrapped?.staves.find(item=>item.track===track);
        if (!system || !staff) { close(); return; }
      }
    }
    const zoom=wrapped?.zoom || 1, x=(system || state.multitrackLayout).xForTick(tick)*zoom, top=(system?.top || 0)+staff.top*zoom;
    event=lyricsForTrack(track).find(item=>item.tick===tick && item.verseId===verseId)?.event || null;
    const entry=event ? lyricsForTrack(track).find(item=>item.event===event) : null;
    input=document.createElement('input'); input.type='text'; input.value=entry?.text ?? '';
    input.dataset.midiLyricEditor=''; input.setAttribute('aria-label',`${versesForTrack(track).find(verse => verse.id === verseId)?.name || 'Verse 1'} lyric at tick ${tick}`);
    input.title='Space: next note; hyphen: next syllable; Tab: skip; Enter: finish; Escape: cancel; Alt+Space or Alt+Hyphen: literal character';
    input.style.cssText=`position:absolute;z-index:10;left:${Math.max(0,x-55)}px;top:${top+((staff.lyricY ?? 130)-20+Math.max(0,visibleLyricVerses(track,state.hiddenLyricTracks).findIndex(verse=>verse.id===verseId))*LYRIC_ROW_HEIGHT)*zoom}px;width:110px;font:14px sans-serif;`;
    extendButton=document.createElement('button'); extendButton.type='button'; extendButton.textContent='Extend syllable…'; extendButton.dataset.midiLyricExtension='';
    extendButton.title='Choose the last note onset for this lyric extension, or remove the extension.';
    extendButton.style.cssText=`position:absolute;z-index:10;left:${Math.max(0,x-55)}px;top:${top+((staff.lyricY ?? 130)+Math.max(0,visibleLyricVerses(track,state.hiddenLyricTracks).findIndex(verse=>verse.id===verseId))*LYRIC_ROW_HEIGHT)*zoom}px;`;
    extendButton.onclick=editExtension; state.rendererDiv.append(extendButton);
    input.addEventListener('keydown',onKey);
    const field=input;
    field.addEventListener('blur',e=>{
      if (input!==field || e.relatedTarget===extendButton) return;
      if (finish(false)) requestAnimationFrame(()=>{if (!input && actions.isActive()) actions.renderSheetMusic();});
    });
    state.rendererDiv.append(input); input.focus();
    if (caret===null) input.select(); else input.setSelectionRange(caret,caret);
  }
  function commit() {
    if (!input || !state.trackVisibility.isVisible(track)) throw Error('Show the lyric track before editing.');
    const value=input.value, text=value.length ? value : null;
    if (!event && text===null) return false;
    if (state.midiHistory.setLyric(track,event,tick,text,actions.selectionSnapshot(),verseId)) { actions.syncMidiDirty(); return true; }
    return false;
  }
  function finish(render=true) {
    if (!input) return true;
    try { const changed=commit(); close(); if (changed) { if (render) actions.renderSheetMusic(); actions.syncMIDIToolbarState(); } return true; }
    catch (error) { actions.reportMidiEditError(error); return false; }
  }
  async function editExtension() {
    try {
      const existing=event && melismaForLyric(track,event), choices=positions().filter(value=>value>tick);
      if (!choices.length && !existing) throw Error('There is no later note onset for this extension.');
      const ownerInput=input, ownerTrack=track, ownerTick=tick, ownerVerse=verseId, revision=state.midiHistory.revision;
      const response=await promptWorkspace(`Extend to note onset tick (${choices.join(', ')}). Leave blank to remove.`, existing ? String(existing.end) : String(choices[0]), { title: 'Extend syllable' });
      if (!ownerInput?.isConnected || input!==ownerInput || track!==ownerTrack || tick!==ownerTick || verseId!==ownerVerse || state.midiHistory.revision!==revision || !actions.isActive()) return;
      if (response === null) { input.focus(); return; }
      const value=response.trim(), end=value === '' ? null : Number(value);
      if (end !== null && !choices.includes(end)) throw Error('Choose one of the listed note onsets.');
      commit(); event=lyricsForTrack(track).find(item=>item.tick===tick && item.verseId===verseId)?.event;
      if (!event) throw Error('Enter a syllable before adding an extension.');
      if (state.midiHistory.setMelisma(track,event,end,actions.selectionSnapshot())) actions.syncMidiDirty();
      close(); actions.renderSheetMusic(); actions.syncMIDIToolbarState();
    } catch (error) { actions.reportMidiEditError(error); }
  }
  function onKey(e) {
    if ((e.altKey && !e.ctrlKey && !e.metaKey) && (e.key===' ' || e.key==='-')) {
      e.preventDefault(); input.setRangeText(e.key,input.selectionStart,input.selectionEnd,'end'); return;
    }
    if (e.key==='Escape') { e.preventDefault(); close(); return; }
    const advance=(e.key==='Tab' ? (e.shiftKey ? -1 : 1) : (e.key===' ' || e.key==='-' ? 1 : 0));
    if (!advance && e.key!=='Enter') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    try {
      if (e.key==='-' && input.value) input.value += '-';
      commit(); const onsets=positions();
      const next=advance>0 ? onsets.find(value=>value>tick) : [...onsets].reverse().find(value=>value<tick);
      close(); actions.renderSheetMusic(); actions.syncMIDIToolbarState();
      if (advance && next!==undefined) { tick=next; place(); }
    } catch (error) { actions.reportMidiEditError(error); }
  }
  function open() {
    if (!actions.isActive() || !state.trackVisibility.isVisible(state.scoreTrack)) return;
    if (!finish()) return;
    track=state.scoreTrack; verseId=state.midiVerseActions?.activeVerse(track) || '1';
    if (!visibleLyricVerses(track,state.hiddenLyricTracks).some(verse=>verse.id===verseId) && !state.hiddenLyricTracks?.has(track)) { actions.reportMidiEditError(Error('Show the selected lyric verse before editing.')); return; }
    const selected=actions.getSelectedIndices();
    tick=selected.length ? state.currentNotesData[selected[0]].note.on.tick : state.insertionCursor?.tick ?? 0;
    if (state.scorePresentation==='wrapped') { state.scorePresentation='timeline'; actions.renderSheetMusic(); }
    if (state.hiddenLyricTracks?.has(track)) { state.hiddenLyricTracks.delete(track); actions.renderSheetMusic(); state.midiLayers?.refresh(); }
    place();
    if (input && state.statusDiv) state.statusDiv.textContent='Lyrics: Space or hyphen advances, Tab skips, Enter finishes, Escape cancels; Alt+Space/Hyphen inserts literally.';
  }
  function openAt(targetTrack, targetTick, targetVerse, caret=0) {
    if (!actions.isActive() || !state.midiDocument.tracks.includes(targetTrack) || !state.trackVisibility.isVisible(targetTrack)) return;
    if (!visibleLyricVerses(targetTrack,state.hiddenLyricTracks).some(verse=>verse.id===targetVerse) || !finish()) return;
    if (state.midiVerseActions) state.midiVerseActions.selectVerse(targetTrack,targetVerse);
    else actions.selectMidiTrack?.(targetTrack);
    track=targetTrack; tick=targetTick; verseId=targetVerse;
    place(caret);
    if (input && state.statusDiv) state.statusDiv.textContent='Lyrics: click to place the caret; Space or hyphen advances, Tab skips, Enter finishes, Escape cancels.';
  }
  return {open,openAt,finish,close};
}

// Time-signature controls operate at the editor's canonical caret and use document history.
import { prepareTimeSignatureChange } from './MidiTimeSignature.mjs';
import { signatureChanges } from './MidiMultiLayout.mjs';
import { midiTimingAt, prepareTempoChange } from './MidiTempo.mjs';

export function installTimeSignatureControls(wrapper, state, actions) {
  const row=document.createElement('div');row.style.cssText='display:flex;align-items:center;gap:6px;padding:4px 12px;flex-wrap:wrap;';
  const label=document.createElement('span');label.textContent='Time signature at caret:';
  const numerator=document.createElement('input');numerator.type='number';numerator.min='1';numerator.max='255';numerator.step='1';numerator.value='4';numerator.style.width='4em';numerator.setAttribute('aria-label','Time signature numerator');numerator.dataset.midiMeterNumerator='';
  const denominator=document.createElement('select');denominator.setAttribute('aria-label','Time signature denominator');denominator.dataset.midiMeterDenominator='';
  for (const value of [1,2,4,8,16,32,64,128]) {const option=document.createElement('option');option.value=String(value);option.textContent=String(value);denominator.append(option);}denominator.value='4';
  const set=document.createElement('button');set.type='button';set.textContent='Set time signature';set.dataset.midiMeterSet='';
  const tempoLabel=document.createElement('label');tempoLabel.textContent='Tempo (BPM) at caret: ';
  const tempo=document.createElement('input');tempo.type='number';tempo.min='3.577';tempo.max='60000000';tempo.step='any';tempo.style.width='6em';tempo.placeholder='Not set';tempo.dataset.midiTempo='';tempo.setAttribute('aria-label','Tempo BPM at caret');tempoLabel.append(tempo);
  const setTempo=document.createElement('button');setTempo.type='button';setTempo.textContent='Set tempo';setTempo.dataset.midiTempoSet='';
  row.append(label,numerator,document.createTextNode('/'),denominator,set,tempoLabel,setTempo);wrapper.append(row);
  const refreshTiming=()=>{
    if(!state.midiDocument)return;
    const tick=state.insertionCursor?.tick ?? 0,info=midiTimingAt(state.midiDocument,tick,state.midiHistory?.revision);
    if(document.activeElement!==tempo)tempo.value=info.tempo ? String(Number(info.tempo.toFixed(3))) : '';
    if(document.activeElement!==numerator && document.activeElement!==denominator){const value=info.meter || {numerator:4,denominator:4};numerator.value=String(value.numerator);denominator.value=String(value.denominator);}
  };
  window.addEventListener('nodevision-midi-timing-context',refreshTiming);
  state.midiTimingControlsCleanup=()=>window.removeEventListener('nodevision-midi-timing-context',refreshTiming);
  row.addEventListener('focusin',event=>{
    if (event.relatedTarget && row.contains(event.relatedTarget) || !state.midiDocument) return;
    const tick=state.insertionCursor?.tick ?? 0,change=signatureChanges(state.midiDocument).filter(item=>item.tick<=tick).at(-1);
    if(change){numerator.value=String(change.numerator);denominator.value=String(change.denominator);}
  });
  set.addEventListener('click',()=>{
    if (!state.midiDocument || !state.midiHistory) return;
    try {
      const tick=state.insertionCursor?.tick ?? 0;
      const change=prepareTimeSignatureChange(state.midiDocument,tick,Number(numerator.value),Number(denominator.value));
      if (!change) return;
      actions.stopPlayback({resetIndex:false});state.midiHistory.trackChange(change,actions.selectionSnapshot());
      actions.renderSheetMusic();actions.syncMidiDirty();actions.syncMIDIToolbarState();window.dispatchEvent(new Event('nodevision-midi-timing-context'));
      if(state.statusDiv)state.statusDiv.textContent=`Time signature set to ${numerator.value}/${denominator.value} at tick ${tick}.`;
      state.midiRoot.focus({preventScroll:true});
    } catch(error) {actions.reportMidiEditError(error);}
  });
  setTempo.addEventListener('click',()=>{
    if(!state.midiDocument || !state.midiHistory)return;
    try {
      const tick=state.insertionCursor?.tick ?? 0,change=prepareTempoChange(state.midiDocument,tick,Number(tempo.value));
      if(change){actions.stopPlayback({resetIndex:false});state.midiHistory.trackChange(change,actions.selectionSnapshot());actions.syncMidiDirty();actions.syncMIDIToolbarState();}
      window.dispatchEvent(new Event('nodevision-midi-timing-context'));
      if(state.statusDiv)state.statusDiv.textContent=`Tempo set to ${tempo.value} BPM at tick ${tick}.`;
      state.midiRoot.focus({preventScroll:true});
    }catch(error){actions.reportMidiEditError(error);}
  });
}

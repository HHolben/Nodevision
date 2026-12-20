// Time-signature controls operate at the editor's canonical caret and use document history.
import { prepareTimeSignatureChange } from './MidiTimeSignature.mjs';
import { signatureChanges } from './MidiMultiLayout.mjs';

export function installTimeSignatureControls(wrapper, state, actions) {
  const row=document.createElement('div');row.style.cssText='display:flex;align-items:center;gap:6px;padding:4px 12px;flex-wrap:wrap;';
  const label=document.createElement('span');label.textContent='Time signature at caret:';
  const numerator=document.createElement('input');numerator.type='number';numerator.min='1';numerator.max='255';numerator.step='1';numerator.value='4';numerator.style.width='4em';numerator.setAttribute('aria-label','Time signature numerator');numerator.dataset.midiMeterNumerator='';
  const denominator=document.createElement('select');denominator.setAttribute('aria-label','Time signature denominator');denominator.dataset.midiMeterDenominator='';
  for (const value of [1,2,4,8,16,32,64,128]) {const option=document.createElement('option');option.value=String(value);option.textContent=String(value);denominator.append(option);}denominator.value='4';
  const set=document.createElement('button');set.type='button';set.textContent='Set time signature';set.dataset.midiMeterSet='';
  row.append(label,numerator,document.createTextNode('/'),denominator,set);wrapper.append(row);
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
      actions.renderSheetMusic();actions.syncMidiDirty();actions.syncMIDIToolbarState();
      if(state.statusDiv)state.statusDiv.textContent=`Time signature set to ${numerator.value}/${denominator.value} at tick ${tick}.`;
      state.midiRoot.focus({preventScroll:true});
    } catch(error) {actions.reportMidiEditError(error);}
  });
}

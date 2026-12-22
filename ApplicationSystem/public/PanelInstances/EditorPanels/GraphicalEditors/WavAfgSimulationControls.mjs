// Virtual AFG3102 controls. All simulated operations use the independently
// reviewed server session; this component has no physical-device access.
import { parseWavFormat } from '../../Common/Waveform/Wav/WavFormat.mjs';
import { normalizedWavOutputRange } from '../../../DeviceManagement/WavOutputSamples.mjs';
import { prepareSignalOutput } from '../../../DeviceManagement/SignalOutputConversion.mjs';
import { encodeAfg3102Waveform, decodeAfg3102Waveform } from '../../../Instrumentation/TekAfg3102Waveform.mjs';
import { createChannel } from '../../Common/Waveform/Channel.mjs';
import { createWaveformViewport } from '../../Common/Waveform/Viewport/Viewport.mjs';

const caps = Object.freeze({ minSampleRate:.001, maxSampleRate:1e9, minVoltage:-10, maxVoltage:10, maxVpp:20, maxSamples:131072, bits:14 });
const base = '/api/instrumentation/afg-simulation';
export function createWavAfgSimulationControls({ panel, box, snapshot, valid, selectedRange, channels, show }) {
  const area = document.createElement('section'); area.hidden = true; area.dataset.wavPlayback = 'afg-simulation';
  const title = document.createElement('strong'); title.textContent = 'Simulated Tektronix AFG3102 — no physical output'; area.append(title);
  const label = (text, control) => { const el=document.createElement('label'); el.style.cssText='display:inline-flex;gap:4px;align-items:center;margin:3px'; el.append(`${text} `,control); area.append(el); return control; };
  const select = (name, values) => { const el=document.createElement('select'); el.dataset.afgField=name; for(const [value,text] of values) el.add(new Option(text,value)); return el; };
  const number = (name, value, min='0') => { const el=document.createElement('input'); el.type='number'; el.step='any'; el.min=min; el.value=value; el.style.width='7em'; el.dataset.afgField=name; return el; };
  const button = (text, action) => { const el=document.createElement('button'); el.type='button'; el.dataset.afgAction=action; el.textContent=text; area.append(el); return el; };
  const channel = label('Output channel',select('channel',[['CH1','CH1'],['CH2','CH2']]));
  const amplitude = label('Amplitude (Vpp)',number('amplitude','1'));
  const offset = label('Offset (V)',number('offset','0','-10'));
  const frequency = label('Repetition frequency (Hz; blank preserves duration)',number('frequency',''));
  const load = label('Load',select('load',[['50','50 Ω'],['high impedance','High impedance']]));
  const points = label('Output samples (0 keeps source length)',number('points','0'));
  const resample=document.createElement('input'); resample.type='checkbox'; resample.dataset.afgField='resample'; label('Allow resampling',resample);
  const preview = button('Preview output','preview'), review = button('Review simulated output','review'), disable = button('Disable simulated output','disable'); disable.disabled=true;
  const details=document.createElement('p'); details.dataset.afgSimulation='details'; details.textContent='Choose a source interval and preview its expected voltage before review.'; area.append(details); box.append(area);
  const graph=document.createElement('section'); graph.hidden=true; graph.dataset.afgSimulation='graph'; panel.append(graph);
  let visible=false, disposed=false, proposal, revision, currentId, poll, viewport, busy=false, sequence=0;
  const setBusy = value => { busy=value; review.disabled=value || !proposal; preview.disabled=value; for(const input of [channel,amplitude,offset,frequency,load,points,resample]) input.disabled=value; disable.disabled=!currentId; };
  function clearGraph() { viewport?.dispose(); viewport=null; graph.replaceChildren(); graph.hidden=true; delete graph.dataset.afgActual; }
  function display(values, rate, heading) { clearGraph(); const h=document.createElement('h3'); h.textContent=heading; const canvas=document.createElement('canvas'); canvas.setAttribute('aria-label',heading); graph.append(h,canvas); graph.hidden=false; viewport=createWaveformViewport({canvas,host:graph,channel:createChannel({id:'afg-sim',name:'AFG simulation',samples:values,timing:{rate},calibration:{unit:'V'}})}); }
  function invalidate() { if (busy && currentId) void cancel('The source or settings changed; the simulated output session was closed.'); else sequence++; proposal=null; clearGraph(); review.disabled=true; }
  async function cancel(message) {
    const id=currentId; currentId=null; clearInterval(poll); poll=undefined; sequence++; setBusy(false);
    if (id) { try { const r=await fetch(`${base}/${id}/cancel`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}'}); if (!r.ok || !(await r.json()).shutdownConfirmed) throw Error('Shutdown could not be confirmed.'); if(message)show(message); } catch { show('Simulated output state unknown — verify and disable the simulated instrument manually.'); } }
  }
  for (const field of [channel,amplitude,offset,frequency,load,points,resample,channels]) field.addEventListener('change',invalidate);
  preview.addEventListener('click',() => {
    try {
      const current=snapshot(), format=parseWavFormat(current.bytes), selected=selectedRange(current), source=channels.value==='all'?0:Number(channels.value);
      const first=Math.round(selected.start*format.rate), last=Math.min(format.frames,Math.round(selected.end*format.rate)), length=last-first;
      if (!Number.isSafeInteger(source) || source<0 || source>=format.channels || length<2 || length>4000000) throw Error('Choose a valid source channel and an interval of 2 to 4,000,000 samples.');
      const requested=Number(points.value), count=requested===0?length:requested;
      if (!Number.isSafeInteger(count) || count<2 || count>131072) throw Error('Choose 2–131,072 output samples, or a shorter source interval.');
      if (count!==length && !resample.checked) throw Error('Changing the sample count requires explicit resampling approval.');
      const values=normalizedWavOutputRange(current.bytes,source,first,last), vpp=Number(amplitude.value), dc=Number(offset.value), rate=format.rate*count/length;
      const converted=prepareSignalOutput({samples:values,sourceRate:format.rate,sampleRate:rate,vpp,offset:dc,allowResample:resample.checked,capabilities:caps});
      if (!(vpp>0)) throw Error('Amplitude must be greater than zero.');
      const normalized=Float64Array.from(converted.values,v=>(v-dc)*2/vpp), block=encodeAfg3102Waveform(normalized), quantized=Float64Array.from(decodeAfg3102Waveform(block),v=>dc+v*vpp/2);
      const freq=frequency.value.trim()?Number(frequency.value):format.rate/length;
      if (!Number.isFinite(freq) || freq<.001 || freq>50e6) throw Error('Frequency must be 0.001 to 50,000,000 Hz.');
      const limit=load.value==='50'?5:10, minimum=load.value==='50'?.02:.04;
      if (vpp<minimum || vpp>limit*2 || Math.abs(dc)+vpp/2>limit) throw Error('Amplitude and offset exceed conservative limits for the selected load.');
      let binary=''; for(let i=0;i<block.length;i+=32768) binary+=String.fromCharCode(...block.subarray(i,i+32768));
      const duration=1/freq; let min=Infinity,max=-Infinity; for(const value of quantized){min=Math.min(min,value);max=Math.max(max,value);}
      proposal={documentId:current.id,documentRevision:current.revision,channel:channel.value,block:btoa(binary),amplitude:vpp,offset:dc,frequency:freq,load:load.value}; revision=current.revision;
      const discontinuity=quantized[0]-quantized[quantized.length-1];
      details.textContent=`${length} source samples → ${quantized.length} output samples; ${duration} s per repetition, ${freq} Hz; ${vpp} Vpp setting, ${dc} V offset; first-to-last discontinuity ${discontinuity} V. ${count!==length?'Resampling approved; downsampling uses a low-pass filter.':'No resampling.'} Quantization uses the documented example range. Preview is calculated, not measured. Output minimum ${min} V, maximum ${max} V.`;
      display(quantized,quantized.length*freq,'Predicted simulated AFG3102 voltage (not measured)'); review.disabled=false; show('Preview ready. Review the simulated upload.');
    } catch(error) { proposal=null; review.disabled=true; clearGraph(); show(error.message); }
  });
  review.addEventListener('click',event => {
    if (!event.isTrusted || !proposal || busy || !valid(revision)) { show('Preview the current document and settings first.'); return; }
    const popup=window.open('about:blank','_blank'); if(!popup){show('The simulated instrument review window was blocked. Allow pop-ups.');return;} try{popup.opener=null;}catch{}
    const selected=proposal, mine=++sequence; setBusy(true);
    void (async()=>{
      const response=await fetch(base,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(selected)}), body=await response.json();
      if(!response.ok)throw Error(body.error || 'Simulated output review unavailable.');
      if(!/^[a-f0-9]{48}$/.test(body.id || ''))throw Error('Invalid simulated output session.'); currentId=body.id;
      const url=new URL(body.launchUrl); if(url.protocol!=='http:' || !/^nodevision-instrument-[a-f0-9]{32}\.localhost$/.test(url.hostname) || !url.port || !/^\/launch\/[a-f0-9]{64}$/.test(url.pathname) || url.search || url.hash || url.username || url.password)throw Error('Invalid simulated review address.');
      if(disposed || mine!==sequence || !valid(revision))throw Error('The source document changed before review.');
      popup.location.replace(url.href); show('Use the separate simulated instrument review to approve upload, configuration and output.'); setBusy(true); disable.disabled=false;
      poll=setInterval(async()=>{
        if(disposed || mine!==sequence)return; if(!valid(revision)){await cancel('The source document changed; simulated output was closed.');return;}
        try { const r=await fetch(`${base}/${body.id}`,{credentials:'same-origin',cache:'no-store'}); if(!r.ok)throw Error('The simulated review ended.'); const state=await r.json();
          if(disposed || mine!==sequence)return;
          if(state.state==='enabled' && state.output?.samples && !graph.dataset.afgActual){ const values=Float64Array.from(state.output.samples); display(values,values.length*state.output.frequency,'Decoded simulated instrument output (not measured)'); graph.dataset.afgActual='yes'; show('Simulated output enabled. Disable it in the review or here.'); }
          else if(state.state==='uploaded')show('Simulated waveform uploaded and verified; approve configuration in the review.');
          else if(state.state==='configured')show('Simulated configuration verified; approve output in the review.');
          else if(state.state==='disabled')show('Simulated output disabled and verified.');
          else if(state.state==='failed'){show(state.error || 'Simulated output failed.');clearInterval(poll);poll=undefined;}
        } catch(error){clearInterval(poll);poll=undefined;currentId=null;setBusy(false);show(error.message);}
      },500);
    })().catch(async error=>{try{popup.close();}catch{} if(currentId)await cancel();else setBusy(false);if(!disposed)show(error.message);});
  });
  disable.addEventListener('click',()=>{void cancel('Simulated output session closed.');});
  review.disabled=true;
  return Object.freeze({ setVisible(value){ if(visible&&!value)void cancel('Simulated output session closed.'); visible=value; area.hidden=!value; if(!value){proposal=null;clearGraph();} }, invalidate, dispose(){if(disposed)return;void cancel();disposed=true;clearGraph();graph.remove();area.remove();} });
}

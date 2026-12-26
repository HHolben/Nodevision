// AFG3102 controls. Both physical and simulated operations require independent
// review; the ordinary workspace can propose and cancel, but cannot approve.
import { parseWavFormat } from '../../Common/Waveform/Wav/WavFormat.mjs';
import { normalizedWavOutputRange } from '../../../DeviceManagement/WavOutputSamples.mjs';
import { prepareSignalOutput } from '../../../DeviceManagement/SignalOutputConversion.mjs';
import { encodeAfg3102Waveform, decodeAfg3102Waveform } from '../../../Instrumentation/TekAfg3102Waveform.mjs';
import { createChannel } from '../../Common/Waveform/Channel.mjs';
import { createWaveformViewport } from '../../Common/Waveform/Viewport/Viewport.mjs';

const caps = Object.freeze({ minSampleRate:.001, maxSampleRate:1e9, minVoltage:-10, maxVoltage:10, maxVpp:20, maxSamples:131072, bits:14 });
const simulationBase = '/api/instrumentation/afg-simulation', physicalBase = '/api/instrumentation/usb-afg-output';
export function createWavAfgSimulationControls({ panel, box, snapshot, valid, selectedRange, scopeSource = () => null, scopeRange, channels, show }) {
  const area = document.createElement('section'); area.hidden = true; area.dataset.wavPlayback = 'afg-simulation';
  const title = document.createElement('strong'); title.textContent = 'Simulated Tektronix AFG3102 — no physical output'; area.append(title);
  const label = (text, control) => { const el=document.createElement('label'); el.style.cssText='display:inline-flex;gap:4px;align-items:center;margin:3px'; el.append(`${text} `,control); area.append(el); return control; };
  const select = (name, values) => { const el=document.createElement('select'); el.dataset.afgField=name; for(const [value,text] of values) el.add(new Option(text,value)); return el; };
  const number = (name, value, min='0') => { const el=document.createElement('input'); el.type='number'; el.step='any'; el.min=min; el.value=value; el.style.width='7em'; el.dataset.afgField=name; return el; };
  const button = (text, action) => { const el=document.createElement('button'); el.type='button'; el.dataset.afgAction=action; el.textContent=text; area.append(el); return el; };
  const sourceType = label('Signal source',select('source',[['wav','WAV document'],['scope','Released calibrated oscilloscope CH1']]));
  const channel = label('Output channel',select('channel',[['CH1','CH1'],['CH2','CH2']]));
  const amplitude = label('Amplitude (Vpp)',number('amplitude','1'));
  const offset = label('Offset (V)',number('offset','0','-10'));
  const frequency = label('Repetition frequency (Hz; blank preserves duration)',number('frequency',''));
  const period = label('Period (s)',number('period',''));
  const load = label('Load',select('load',[['50','50 Ω'],['high impedance','High impedance']]));
  const points = label('Output samples (0 keeps source length)',number('points','0'));
  const resample=document.createElement('input'); resample.type='checkbox'; resample.dataset.afgField='resample'; label('Allow resampling',resample);
  const preview = button('Preview output','preview'), review = button('Review simulated output','review'), disable = button('Disable simulated output','disable'); disable.disabled=true;
  const details=document.createElement('p'); details.dataset.afgSimulation='details'; details.textContent='Choose a source interval and preview its expected voltage before review.'; area.append(details); box.append(area);
  const diagnostics=document.createElement('details'), diagnosticTitle=document.createElement('summary'), diagnosticText=document.createElement('pre'); diagnosticTitle.textContent='Instrument diagnostics'; diagnosticText.textContent='No instrument operation has been recorded.'; diagnostics.append(diagnosticTitle,diagnosticText);
  const copy=document.createElement('button'),exportButton=document.createElement('button'); copy.type=exportButton.type='button';copy.textContent='Copy diagnostics';exportButton.textContent='Export diagnostics';copy.dataset.afgAction='copy-diagnostics';exportButton.dataset.afgAction='export-diagnostics';copy.disabled=exportButton.disabled=true;diagnostics.append(copy,exportButton);area.append(diagnostics);
  const graph=document.createElement('section'); graph.hidden=true; graph.dataset.afgSimulation='graph'; panel.append(graph);
  let visible=false, disposed=false, proposal, proposalScope, sourceOverlay, revision, currentId, currentBase, target=null, poll, viewport, busy=false, sequence=0, report;
  function remember(state) { if(!state?.diagnostics)return;report={kind:'nodevision.afg-output-diagnostics',version:1,...state.diagnostics};diagnosticText.textContent=JSON.stringify(report,null,2);copy.disabled=exportButton.disabled=false; }
  copy.addEventListener('click',event=>{if(!event.isTrusted || !report)return;if(!navigator.clipboard?.writeText){show('Copy is unavailable; use Export diagnostics.');return;}void navigator.clipboard.writeText(JSON.stringify(report,null,2)).then(()=>show('Instrument diagnostics copied.')).catch(()=>show('Could not copy diagnostics; use Export diagnostics.'));});
  exportButton.addEventListener('click',event=>{if(!event.isTrusted || !report)return;const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='nodevision-afg-diagnostics.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);show('Instrument diagnostics exported.');});
  const setBusy = value => { busy=value; review.disabled=value || !proposal; preview.disabled=value; for(const input of [sourceType,channel,amplitude,offset,frequency,period,load,points,resample]) input.disabled=value; disable.disabled=!currentId; };
  function clearGraph() { viewport?.dispose(); viewport=null; graph.replaceChildren(); graph.hidden=true; delete graph.dataset.afgActual; }
  function display(values, rate, heading, overlay=sourceOverlay) { clearGraph(); const h=document.createElement('h3'); h.textContent=heading; const canvas=document.createElement('canvas'); canvas.setAttribute('aria-label',heading); graph.append(h,canvas); graph.hidden=false; const generated=createChannel({id:'afg-output',name:'Predicted output',samples:values,timing:{rate},calibration:{unit:'V'}}); viewport=createWaveformViewport({canvas,host:graph,channel:generated}); if(overlay){const original=createChannel({id:'afg-source',name:'Source',samples:overlay.samples,timing:{rate:overlay.rate},calibration:{unit:'V'}}),legend=document.createElement('p');legend.textContent='Green: predicted or simulated instrument output. Blue: source waveform, scaled to volts.';graph.append(legend);viewport.setTraces([{id:generated.id,channel:generated,color:'#48d14f',visible:true},{id:original.id,channel:original,color:'#4a9dff',visible:true}],{fit:true});} }
  function invalidate() { if (busy && currentId) void cancel('The source or settings changed; the output session was closed and shutdown confirmed.'); else sequence++; proposal=null; clearGraph(); review.disabled=true; }
  async function cancel(message) {
    const id=currentId, base=currentBase; currentId=null; currentBase=null; clearInterval(poll); poll=undefined; sequence++; setBusy(false);
    if (id) { try { const r=await fetch(`${base}/${id}/cancel`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:'{}',keepalive:true}); const result=await r.json(); if(!r.ok)throw Error('Shutdown could not be confirmed.'); if(base===physicalBase && result.outputUntouched){show('Review closed without sending an output command; instrument output state was not checked.');return;} if(!result.shutdownConfirmed)throw Error('Shutdown could not be confirmed.'); if(message)show(message); } catch { show(base===physicalBase?'Output state unknown — verify and disable the physical instrument manually.':'Simulated output state unknown — verify and disable the simulated instrument manually.'); } }
  }
  frequency.addEventListener('input',()=>{const f=Number(frequency.value);period.value=frequency.value && f>0?String(1/f):'';});
  period.addEventListener('input',()=>{const p=Number(period.value);frequency.value=period.value && p>0?String(1/p):'';});
  for (const field of [sourceType,channel,amplitude,offset,frequency,period,load,points,resample,channels]) field.addEventListener('change',invalidate);
  preview.addEventListener('click',() => {
    try {
      const current=snapshot(), format=parseWavFormat(current.bytes), scope=sourceType.value==='scope'?scopeSource():null;
      if(sourceType.value==='scope' && (!scope || !scope.valid()))throw Error('The released oscilloscope measurement is no longer available; acquire it again.');
      const selected=scope?scopeRange(scope):selectedRange(current), source=channels.value==='all'?0:Number(channels.value), sourceRate=scope?scope.sampleRate:format.rate, total=scope?scope.count:format.frames;
      const first=Math.round(selected.start*sourceRate), last=Math.min(total,Math.round(selected.end*sourceRate)), length=last-first;
      if ((!scope && (!Number.isSafeInteger(source) || source<0 || source>=format.channels)) || length<2 || length>4000000) throw Error('Choose a valid source channel and an interval of 2 to 4,000,000 samples.');
      const requested=Number(points.value), count=requested===0?length:requested;
      if (!Number.isSafeInteger(count) || count<2 || count>131072) throw Error('Choose 2–131,072 output samples, or a shorter source interval.');
      if (count!==length && !resample.checked) throw Error('Changing the sample count requires explicit resampling approval.');
      const values=scope?scope.copySamples().slice(first,last):normalizedWavOutputRange(current.bytes,source,first,last), vpp=Number(amplitude.value), dc=Number(offset.value), rate=count===length?sourceRate:sourceRate*count/length;
      const converted=prepareSignalOutput(scope?{samples:values,sourceRate,sampleRate:rate,sourceUnit:'V',offset:0,allowResample:resample.checked,capabilities:caps}:{samples:values,sourceRate,sampleRate:rate,vpp,offset:dc,allowResample:resample.checked,capabilities:caps});
      if (!(vpp>0)) throw Error('Amplitude must be greater than zero.');
      const normalized=Float64Array.from(converted.values,v=>(v-dc)*2/vpp);
      if(normalized.some(value=>!Number.isFinite(value)||Math.abs(value)>1))throw Error('The selected voltage range cannot represent the calibrated source; adjust amplitude or offset. No clipping was applied.');
      const block=encodeAfg3102Waveform(normalized), quantized=Float64Array.from(decodeAfg3102Waveform(block),v=>dc+v*vpp/2);
      const freq=frequency.value.trim()?Number(frequency.value):sourceRate/length;
      if (!Number.isFinite(freq) || freq<.001 || freq>50e6) throw Error('Frequency must be 0.001 to 50,000,000 Hz.');
      const limit=load.value==='50'?5:10, minimum=load.value==='50'?.02:.04;
      if (vpp<minimum || vpp>limit*2 || Math.abs(dc)+vpp/2>limit) throw Error('Amplitude and offset exceed conservative limits for the selected load.');
      let binary=''; for(let i=0;i<block.length;i+=32768) binary+=String.fromCharCode(...block.subarray(i,i+32768));
      const duration=1/freq; let min=Infinity,max=-Infinity; for(const value of quantized){min=Math.min(min,value);max=Math.max(max,value);}
      let maxQuantization=0,maxResamplingDifference=0;
      for(let i=0;i<quantized.length;i++){maxQuantization=Math.max(maxQuantization,Math.abs(quantized[i]-converted.values[i]));const at=i*sourceRate/rate,left=Math.min(values.length-1,Math.floor(at)),right=Math.min(values.length-1,left+1),reference=values[left]+(values[right]-values[left])*(at-left),sourceVolts=scope?reference:dc+vpp*reference/2;maxResamplingDifference=Math.max(maxResamplingDifference,Math.abs(converted.values[i]-sourceVolts));}
      proposal={documentId:current.id,documentRevision:current.revision,channel:channel.value,block:btoa(binary),amplitude:vpp,offset:dc,frequency:freq,load:load.value}; revision=current.revision; proposalScope=scope;
      sourceOverlay={samples:Float64Array.from(values,v=>scope?v:dc+vpp*v/2),rate:sourceRate};
      const discontinuity=quantized[0]-quantized[quantized.length-1];
      details.textContent=`${scope?'Calibrated oscilloscope source in volts; first sample time '+scope.origin+' s. ':'Normalized WAV source. '}${length} source samples → ${quantized.length} output samples; source interval ${1/sourceRate} s, nominal output interval ${1/(quantized.length*freq)} s; ${duration} s per repetition, ${Number(freq.toPrecision(12))} Hz; period difference ${duration-length/sourceRate} s. ${vpp} Vpp setting, ${dc} V offset; first-to-last discontinuity ${discontinuity} V; output minimum ${min} V, maximum ${max} V. Maximum quantization difference ${maxQuantization} V; resampling difference against linear source samples ${maxResamplingDifference} V. ${count!==length?'Resampling approved; downsampling uses a low-pass filter.':'No resampling.'} Timing is nominal; instrument interpolation and physical output are not measured.`;
      display(quantized,quantized.length*freq,'Predicted AFG3102 voltage (not measured)'); review.disabled=false; show(`Preview ready. Review the ${target ? 'physical' : 'simulated'} upload.`);
    } catch(error) { proposal=null; review.disabled=true; clearGraph(); show(error.message); }
  });
  review.addEventListener('click',event => {
    if (!event.isTrusted || !proposal || busy || !valid(revision) || (proposalScope && (scopeSource()!==proposalScope || !proposalScope.valid()))) { show('Preview the current document and settings first.'); return; }
    const popup=window.open('about:blank','_blank'); if(!popup){show('The instrument review window was blocked. Allow pop-ups.');return;} try{popup.opener=null;}catch{}
    const selected=target?{...proposal,...target}:proposal, base=target?physicalBase:simulationBase, mine=++sequence; setBusy(true);
    void (async()=>{
      const response=await fetch(base,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(selected)}), body=await response.json();
      if(!response.ok)throw Error(body.error || 'Simulated output review unavailable.');
      if(!/^[a-f0-9]{48}$/.test(body.id || ''))throw Error('Invalid instrument output session.'); currentId=body.id; currentBase=base;
      const url=new URL(body.launchUrl); if(url.protocol!=='http:' || !/^nodevision-instrument-[a-f0-9]{32}\.localhost$/.test(url.hostname) || !url.port || !/^\/launch\/[a-f0-9]{64}$/.test(url.pathname) || url.search || url.hash || url.username || url.password)throw Error('Invalid simulated review address.');
      if(disposed || mine!==sequence || !valid(revision))throw Error('The source document changed before review.');
      popup.location.replace(url.href); show(`Use the separate ${target?'physical':'simulated'} instrument review to approve upload, configuration and output.`); setBusy(true); disable.disabled=false;
      let polling=false;
      poll=setInterval(async()=>{
        if(polling)return;polling=true;
        try {
        if(disposed || mine!==sequence)return; if(!valid(revision) || (proposalScope && (scopeSource()!==proposalScope || !proposalScope.valid()))){await cancel('The source document or measurement changed; the output session was closed.');return;}
        try { if(base===physicalBase){const heartbeat=await fetch(`${base}/${body.id}/heartbeat`,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({documentId:selected.documentId,documentRevision:selected.documentRevision,digest:body.digest})});if(!heartbeat.ok)throw Error('The source document lease ended.');} const r=await fetch(`${base}/${body.id}`,{credentials:'same-origin',cache:'no-store'}); if(!r.ok)throw Error('The instrument review ended.'); const state=await r.json();remember(state);
          if(disposed || mine!==sequence)return;
          if(state.state==='enabled' && state.output?.samples && !graph.dataset.afgActual){ const values=Float64Array.from(state.output.samples); display(values,values.length*state.output.frequency,'Decoded simulated instrument output (not measured)'); graph.dataset.afgActual='yes'; show('Simulated output enabled. Disable it in the review or here.'); }
          else if(state.state==='enabled' && base===physicalBase)show('Physical output enabled. Disable it in the review or here.');
          else if(state.state==='uploaded')show('Waveform uploaded and verified; approve configuration in the review.');
          else if(state.state==='configured')show('Configuration verified; approve output in the review.');
          else if(state.state==='disabled')show('Output disabled and readback verified.');
          else if(state.state==='failed')show(state.error || 'Instrument output failed.');
        } catch(error){clearInterval(poll);poll=undefined;if(base===physicalBase){await cancel();show('Output state unknown — verify and disable the physical instrument manually.');}else{currentId=null;currentBase=null;setBusy(false);show(error.message);}}
        } finally {polling=false;}
      },500);
    })().catch(async error=>{try{popup.close();}catch{} if(currentId)await cancel();else setBusy(false);if(!disposed)show(error.message);});
  });
  disable.addEventListener('click',()=>{void cancel(currentBase===physicalBase?'Physical output session closed; shutdown confirmed.':'Simulated output session closed.');});
  review.disabled=true;
  return Object.freeze({ setVisible(value, physicalTarget=null){ if(visible&&(!value || JSON.stringify(target)!==JSON.stringify(physicalTarget)))void cancel('Instrument output session closed; shutdown confirmed.'); visible=value; target=physicalTarget; area.hidden=!value; sourceType.options[1].disabled=!scopeSource();if(sourceType.options[1].disabled)sourceType.value='wav'; title.textContent=target?'Tektronix AFG3102 — physical output':'Simulated Tektronix AFG3102 — no physical output'; review.textContent=target?'Review physical output':'Review simulated output'; disable.textContent=target?'Disable output':'Disable simulated output'; if(!value){proposal=null;proposalScope=null;clearGraph();} }, invalidate, dispose(){if(disposed)return;void cancel();disposed=true;clearGraph();graph.remove();area.remove();} });
}

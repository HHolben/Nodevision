// Nodevision/scripts/html-resource-compatibility-page.mjs
// Probe existing stored audio, MIDI scores and waveform rendering across HTML presentations.

import { renderFile } from '/PanelInstances/ViewPanels/FileViewers/ViewHTML.mjs';
import { renderEditor } from '/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditor.mjs';
import { mountBasicHtmlFrameEditor } from '/PanelInstances/EditorPanels/GraphicalEditors/HTMLeditorComponents/HtmlBasicFrameEditor.mjs';
import { installPublishedMidi } from '/ToolbarJSONfiles/installPublishedMidi.mjs';
import { renderAudioWaveformFromUrl } from '/PanelInstances/Common/AudioWaveform.mjs';

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(fn, limit = 10000) { const end = Date.now() + limit; while (Date.now() < end) { const value = fn(); if (value) return value; await pause(50); } return null; }
async function frameReport(frame, source) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { window.removeEventListener('message', receive); reject(Error('Resource frame did not report.')); }, 12000);
    function receive(event) { if (event.source !== frame.contentWindow || event.data?.kind !== 'resource-report') return; clearTimeout(timer); window.removeEventListener('message', receive); resolve(event.data); }
    window.addEventListener('message', receive); source();
  });
}
try {
  const path = 'notes/deep/resources.html';
  let runtime;
  if (crypto.subtle) runtime = await installPublishedMidi(path);
  else {
    // Prepare an already-published fixture using the server's authenticated bundle identity on HTTP LAN.
    const response=await fetch('/api/published-midi-runtime'),text=await response.text(),digest=response.headers.get('x-nodevision-published-midi-sha256');
    if(!response.ok || !/^[a-f0-9]{64}$/.test(digest||''))throw Error('Could not identify the publication fixture runtime.');
    const saved=await fetch('/api/save',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({path:`NodevisionDependencies/score-${digest}.mjs`,content:text,encoding:'utf8'})});
    if(!saved.ok)throw Error('Could not save the publication fixture runtime.');
    runtime=`../../NodevisionDependencies/score-${digest}.mjs`;
  }
  const videoCanvas=document.createElement('canvas');videoCanvas.width=32;videoCanvas.height=24;
  const videoContext=videoCanvas.getContext('2d'),stream=videoCanvas.captureStream(10),chunks=[],recorder=new MediaRecorder(stream,{mimeType:'video/webm'});
  recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
  const recording=new Promise(resolve=>{recorder.onstop=resolve;});recorder.start();
  for(let i=0;i<8;i++){videoContext.fillStyle=i%2?'blue':'orange';videoContext.fillRect(0,0,32,24);await pause(100);}
  recorder.stop();await recording;stream.getTracks().forEach(track=>track.stop());
  const videoBytes=new Uint8Array(await new Blob(chunks,{type:'video/webm'}).arrayBuffer());
  let binary='';for(const byte of videoBytes)binary+=String.fromCharCode(byte);
  const videoSave=await fetch('/api/save',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({path:'notes/deep/clip.webm',content:btoa(binary),encoding:'base64',mimeType:'video/webm'})});
  if(!videoSave.ok)throw Error('Could not save video fixture.');
  const reportScript = `<script>addEventListener('message',e=>{if(e.data?.kind==='fixture-scroll')scrollTo(0,e.data.y)});setTimeout(async()=>{const a=document.querySelector('audio'),v=document.querySelector('video'),w=document.querySelector('[data-nv-midi-score]'),t=document.querySelector('table'),f=document.querySelector('iframe');let played=false,videoPlayed=false;try{a.muted=true;await a.play();played=true;a.pause()}catch{}try{v.muted=true;await v.play();videoPlayed=true;v.pause()}catch{}parent.postMessage({kind:'resource-report',audioReady:a.readyState,audioError:a.error?.code||0,played,videoReady:v.readyState,videoWidth:v.videoWidth,videoPlayed,tableVisible:t.getBoundingClientRect().width>0&&t.textContent.includes('42'),iframeLoaded:f.dataset.loaded==='yes',score:Boolean(w.shadowRoot?.querySelector('svg')),scoreStatus:w.shadowRoot?.querySelector('[role=status]')?.textContent||'',url:document.URL.split('?')[0]},'*')},3500)</script>`;
  const html = `<!doctype html><html><body><img src="same.png"><div data-nv-midi-score="score.mid" contenteditable="false"></div><audio controls src="tone.wav"></audio><video muted controls src="clip.webm"></video><table><tr><td>42</td></tr></table><iframe srcdoc="&lt;p&gt;Nested content&lt;/p&gt;" onload="this.dataset.loaded='yes'"></iframe><script>/* nodevision-published-midi */ import(${JSON.stringify('./' + runtime)});</script>${reportScript}</body></html>`;
  const save = await fetch('/api/save', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({path,content:html,encoding:'utf8'}) });
  if (!save.ok) throw Error('Could not save compatibility fixture.');
  const host=document.querySelector('#editor'), view=document.querySelector('#viewer');
  window.__nvCompatPhase='publication';
  const direct=document.createElement('iframe');document.body.append(direct);
  const published=await frameReport(direct,()=>{direct.src='/Notebook/notes/deep/resources.html';});direct.remove();
  window.__nvCompatPhase='viewer';
  const createdBlobs=[],revokedBlobs=[],createBlob=URL.createObjectURL,revokeBlob=URL.revokeObjectURL;
  URL.createObjectURL=function(value){const url=createBlob.call(URL,value);createdBlobs.push(url);return url;};
  URL.revokeObjectURL=function(url){revokedBlobs.push(url);return revokeBlob.call(URL,url);};
  const frame=document.createElement('iframe');view.replaceChildren(frame);
  const viewerPromise=frameReport(frame,()=>{});await renderFile(path,view,frame,'/Notebook',{background:true});const viewer=await viewerPromise;
  viewer.sandboxScore=viewer.score;
  const hosted=await until(()=>{const widget=view.querySelector('[data-nv-midi-score]');return widget?.shadowRoot?.querySelector('svg') && widget.parentElement.getBoundingClientRect().width>0 ? widget : null;});
  viewer.score=Boolean(hosted);viewer.scoreVisible=Boolean(hosted?.getBoundingClientRect().width);
  if(hosted){const top=hosted.getBoundingClientRect().top;frame.contentWindow.postMessage({kind:'fixture-scroll',y:80},'*');viewer.scoreFollowsScroll=Boolean(await until(()=>hosted.getBoundingClientRect().top<top-10,3000));frame.contentWindow.postMessage({kind:'fixture-scroll',y:0},'*');await until(()=>Math.abs(hosted.getBoundingClientRect().top-top)<3,3000);}
  const play=hosted?.shadowRoot?.querySelector('button');viewer.scorePlayable=Boolean(play&&!play.disabled);
  const scoreContexts=[];
  if(viewer.scorePlayable){
    const OriginalAudioContext=window.AudioContext;
    window.AudioContext=class extends OriginalAudioContext {constructor(...args){super(...args);scoreContexts.push(this);}};
    try{play.click();viewer.scorePlayed=Boolean(await until(()=>scoreContexts.some(context=>context.state==='running'),3000));hosted.shadowRoot.querySelectorAll('button')[1]?.click();}
    finally{window.AudioContext=OriginalAudioContext;}
  }
  view._dispose();
  viewer.scoreDisposed=Boolean(hosted&&!hosted.isConnected&&await until(()=>scoreContexts.every(context=>context.state==='closed'),3000));
  viewer.scoreBlobRevoked=createdBlobs.length>0 && createdBlobs.every(url=>revokedBlobs.includes(url));
  URL.createObjectURL=createBlob;URL.revokeObjectURL=revokeBlob;
  const release=await renderEditor(path,host), legacy=host.querySelector('#wysiwyg');
  await until(()=>legacy.querySelector('[data-nv-midi-score]')?.shadowRoot?.querySelector('svg'));
  const audio=legacy.querySelector('audio');await until(()=>audio.readyState>=2 || audio.error);
  let played=false;try{audio.muted=true;await audio.play();played=true;audio.pause();}catch{}
  const video=legacy.querySelector('video');await until(()=>video.readyState>=2||video.error);let videoPlayed=false;try{video.muted=true;await video.play();videoPlayed=true;video.pause();}catch{}
  const editor={audioReady:audio.readyState,audioError:audio.error?.code||0,played,videoReady:video.readyState,videoWidth:video.videoWidth,videoPlayed,tableVisible:Boolean(legacy.querySelector('table')?.textContent.includes('42')),iframePresent:Boolean(legacy.querySelector('iframe')),score:Boolean(legacy.querySelector('[data-nv-midi-score]')?.shadowRoot?.querySelector('svg')),sourcePreserved:host.__nvHtmlEditorContext.getHTML().includes('src="tone.wav"')};
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=64;
  let waveform=false,waveformError='';try{await renderAudioWaveformFromUrl('/Notebook/notes/deep/tone.wav',canvas);waveform=canvas.getContext('2d').getImageData(0,0,128,64).data.some((v,i)=>i%4===1&&v>100);}catch(e){waveformError=e.message;}
  release?.();const isolated=mountBasicHtmlFrameEditor(path,host);await isolated.ready;
  const canonical=host.__nvHtmlEditorContext.getHTML(), isolatedRoot=host.__nvHtmlEditorContext.getEditorElement();
  const isolatedResult={audio:Boolean(isolatedRoot.querySelector('audio')),score:Boolean(isolatedRoot.querySelector('[data-nv-midi-score]')),tableVisible:Boolean(isolatedRoot.querySelector('table')?.textContent.includes('42')),iframe:Boolean(isolatedRoot.querySelector('iframe')),preservesIframe:canonical.includes('srcdoc='),preservesAudio:canonical.includes('src="tone.wav"'),preservesScore:canonical.includes('data-nv-midi-score="score.mid"')};isolated.dispose();
  window.__nvResourceCompatibility={done:true,published,viewer,editor,isolated:isolatedResult,waveform,waveformError};
}catch(error){window.__nvResourceCompatibility={done:true,error:`${window.__nvCompatPhase||'setup'}: ${error.stack||String(error)}`};}

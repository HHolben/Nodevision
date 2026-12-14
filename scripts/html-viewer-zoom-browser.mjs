// Browser regression for the HTML Viewer's actual iframe camera and lifecycle.
import { renderFile } from '/PanelInstances/ViewPanels/FileViewers/ViewHTML.mjs';
import { executePanelZoom, getPanelZoomState, getPanelZoomCapabilities } from '/panels/panelZoomCapabilities.mjs';
import { handleFileViewLinkClick } from '/PanelInstances/ViewPanels/FileViewParts/SelectLinkedPathInFileView.mjs';
import { installHtmlFrameZoom } from '/PanelInstances/ViewPanels/FileViewers/HtmlFrameZoom.mjs';
import { appendPanelZoomModeControls } from '/ToolbarJSONfiles/panelZoomModesWidget.mjs';

export async function checkHtmlViewerZoom({ panel, wheel, tick, ok }, timings) {
  const host=panel(), other=panel(), iframe=document.createElement('iframe');
  window.activeCell=host;
  const html = (kind='small') => `<!doctype html><style>body{margin:0} #text{position:absolute;left:130px;top:80px;width:300px;font:16px/20px sans-serif} #image{position:absolute;left:480px;top:70px;width:120px;height:100px} #link{position:absolute;left:220px;top:130px} #nested{position:absolute;left:20px;top:200px;width:100px;height:80px;overflow:auto} #nested div{height:500px;width:250px} .extra{height:10px}</style><div id="upper">Upper left</div><p id="text">${'The quick brown fox jumps over the lazy dog. '.repeat(12)}</p><img id="image" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="><a id="link" href="target.html">Open target</a><div id="nested"><div>scrollable content</div></div><div id="lower" style="position:absolute;left:620px;top:390px">Lower right</div>${kind==='small'?'':kind==='clean'?`<div style="position:absolute;top:600px">${'Large document text '.repeat(20000)}</div>`:Array.from({length:2000},(_,i)=>`<section class="extra" style="position:absolute;top:${600+i*10}px">Region ${i}<span> fragmented</span></section>`).join('')}`;
  async function load(content,path='camera.html') {
    const loaded=new Promise(resolve=>{const listener=()=>{try {if(!iframe.contentDocument?.querySelector('#text'))return;}catch{return;} iframe.removeEventListener('load',listener);resolve();};iframe.addEventListener('load',listener);});
    await renderFile(path,host,iframe,'/Notebook',{liveContent:{content}});await loaded;await tick();await tick();
  }
  const stats=values=>{values.sort((a,b)=>a-b);return {medianMs:values[Math.floor(values.length*.5)],p95Ms:values[Math.ceil(values.length*.95)-1]};};
  await load(html());
  const doc=iframe.contentDocument, view=iframe.contentWindow, text=doc.querySelector('#text');
  const snapshot=()=>{const range=doc.createRange();range.selectNodeContents(text);return {html:doc.documentElement.outerHTML,count:doc.querySelectorAll('*').length,width:view.innerWidth,height:view.innerHeight,paragraph:[text.offsetWidth,text.offsetHeight],lines:Array.from(range.getClientRects(),r=>[r.x,r.y,r.width,r.height])};};
  const before=snapshot(), state=JSON.stringify(window.NodevisionState), sourceUrl=iframe.src, historyBefore=[history.length,JSON.stringify(history.state)];
  ok(doc.querySelector('#image').naturalWidth>0,'image is rendered in the frame');
  ok(before.width===700 && before.height===450,'frame fills the viewer at baseline: '+JSON.stringify(before));
  ok(getPanelZoomCapabilities(host).geometric && !getPanelZoomCapabilities(host).semantic && !getPanelZoomCapabilities(host).fisheye,'HTML exposes camera only; semantic representation is pending');
  ok(!executePanelZoom(host,'semantic',{action:'set',zoom:2}),'semantic is explicitly unsupported');
  const toolbar=document.createElement('div');document.body.append(toolbar);appendPanelZoomModeControls(toolbar,()=>host);
  ok(toolbar.querySelector('option[value="semantic"]').disabled && toolbar.querySelector('select').title.includes('Ctrl+Shift-wheel'),'toolbar reports HTML camera controls and unsupported semantic mode');
  toolbar.querySelector('[aria-label="Increase panel zoom detail or scale"]').click();toolbar.querySelector('button:last-child').click();
  ok(getPanelZoomState(host).zoom===1,'toolbar reset restores baseline');toolbar.remove();
  let mutations=0, loads=0, writes=0, serializations=0;
  const observer=new MutationObserver(records=>mutations+=records.length); observer.observe(doc.documentElement,{subtree:true,attributes:true,childList:true,characterData:true});
  iframe.addEventListener('load',()=>loads++);
  const fetchBefore=window.fetch; window.fetch=(url,options={})=>{if(options.method && !['GET','HEAD'].includes(options.method.toUpperCase()))writes++;return fetchBefore(url,options);};
  const descriptors=Object.fromEntries(['outerHTML','innerHTML'].map(key=>[key,Object.getOwnPropertyDescriptor(view.Element.prototype,key)]));
  for(const [key,descriptor] of Object.entries(descriptors)) Object.defineProperty(view.Element.prototype,key,{...descriptor,get(){serializations++;return descriptor.get.call(this);}});
  const serializeBefore=view.XMLSerializer.prototype.serializeToString;
  view.XMLSerializer.prototype.serializeToString=function(...args){serializations++;return serializeBefore.apply(this,args);};
  const screen=point=>{const r=iframe.getBoundingClientRect();return {x:r.left+point.x*r.width/iframe.offsetWidth,y:r.top+point.y*r.height/iframe.offsetHeight};};
  let maxError=0;
  for (const [selector,point] of [['#upper',{x:15,y:10}],['#text',{x:240,y:100}],['#image',{x:530,y:120}],['#lower',{x:650,y:410}],['#link',{x:240,y:140}]]) {
    executePanelZoom(host,'geometric',{action:'reset'});
    const start=screen(point), target=doc.querySelector(selector);
    for(const delta of [-50,-80,-40,40,80,50]) {
      const event=wheel(target,{altKey:false,shiftKey:true,deltaY:delta,clientX:point.x,clientY:point.y});
      ok(event.defaultPrevented,'Ctrl+Shift wheel consumed once');const now=screen(point);maxError=Math.max(maxError,Math.abs(now.x-start.x),Math.abs(now.y-start.y));
    }
  }
  ok(maxError<.8,'focal point remains anchored in CSS pixels: '+maxError);
  executePanelZoom(host,'geometric',{action:'reset'});
  const pinch=wheel(text,{altKey:false,deltaY:-10,clientX:240,clientY:100});
  ok(pinch.defaultPrevented && Math.abs(getPanelZoomState(host).zoom-Math.exp(.015))<1e-8 && getPanelZoomState(host,'semantic')===null,'Chromium Ctrl-wheel pinch uses continuous geometric camera once');
  executePanelZoom(host,'geometric',{action:'set',zoom:2});
  const panBefore=getPanelZoomState(host).pan;
  const pan=wheel(doc.body,{ctrlKey:false,altKey:false,deltaX:45,deltaY:35});
  const panAfter=getPanelZoomState(host).pan;
  ok(pan.defaultPrevented && panAfter.x<panBefore.x && panAfter.y<panBefore.y,'two-axis wheel moves camera');
  wheel(doc.body,{ctrlKey:false,altKey:false,deltaX:10000,deltaY:10000});
  ok(!wheel(doc.body,{ctrlKey:false,altKey:false,deltaX:0,deltaY:20}).defaultPrevented,'at camera edge native document scrolling remains available');
  executePanelZoom(host,'geometric',{action:'reset'});executePanelZoom(host,'geometric',{action:'set',zoom:2});
  const nested=doc.querySelector('#nested');nested.scrollTop=20;const nestedBefore=JSON.stringify(getPanelZoomState(host));
  const nestedWheel=wheel(nested,{ctrlKey:false,altKey:false,deltaX:0,deltaY:20});
  ok(!nestedWheel.defaultPrevented && nestedBefore===JSON.stringify(getPanelZoomState(host)),'scrollable nested region takes precedence');
  nested.scrollTop=nested.scrollHeight;wheel(nested,{ctrlKey:false,altKey:false,deltaX:0,deltaY:20});
  ok(JSON.stringify(getPanelZoomState(host))!==nestedBefore,'camera pans once nested region reaches its edge');
  const capBefore=JSON.stringify(getPanelZoomState(host));window.activeCell=other;wheel(doc.body,{ctrlKey:false,altKey:false,deltaX:30,deltaY:30});wheel(text,{altKey:false,shiftKey:true});
  ok(JSON.stringify(getPanelZoomState(host))===capBefore,'inactive retained iframe cannot zoom or pan');window.activeCell=host;
  host.hidden=true;wheel(text,{altKey:false,shiftKey:true});ok(JSON.stringify(getPanelZoomState(host))===capBefore,'hidden retained iframe cannot zoom');host.hidden=false;
  const selected=view.getSelection(), range=doc.createRange();range.selectNodeContents(text);selected.removeAllRanges();selected.addRange(range);const selectedText=selected.toString();
  executePanelZoom(host,'geometric',{action:'reset'});
  const linkAnchor=screen({x:240,y:140});executePanelZoom(host,'geometric',{action:'set',zoom:2,clientX:linkAnchor.x,clientY:linkAnchor.y});
  wheel(doc.body,{ctrlKey:false,altKey:false,deltaX:20,deltaY:20});
  const r=doc.querySelector('#link').getBoundingClientRect(), ir=iframe.getBoundingClientRect();
  const x=ir.left+(r.left+r.width/2)*ir.width/iframe.offsetWidth, y=ir.top+(r.top+r.height/2)*ir.height/iframe.offsetHeight;
  ok(document.elementFromPoint(x,y)===iframe && doc.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('a')===doc.querySelector('#link'),'link hit test follows camera: '+JSON.stringify({x,y,viewport:[innerWidth,innerHeight],frame:[ir.left,ir.top,ir.width,ir.height],link:[r.left,r.top,r.width,r.height],parent:document.elementFromPoint(x,y)?.tagName,child:doc.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.tagName}));
  ok(selected.toString()===selectedText,'text selection survives geometric transforms');
  executePanelZoom(host,'geometric',{action:'reset'});
  ok(JSON.stringify(getPanelZoomState(host))===JSON.stringify({zoom:1,pan:{x:0,y:0}}),'reset clears zoom and pan');
  executePanelZoom(host,'geometric',{action:'set',zoom:999});ok(getPanelZoomState(host).zoom===8,'upper scale bound');
  executePanelZoom(host,'geometric',{action:'set',zoom:.0001});ok(getPanelZoomState(host).zoom===.1,'lower scale bound');
  ok(!executePanelZoom(host,'geometric',{action:'set',zoom:NaN}) && !executePanelZoom(host,'geometric',{action:'set',zoom:-1}),'invalid scales rejected');
  executePanelZoom(host,'geometric',{action:'reset'});
  await tick();
  for(const [key,descriptor] of Object.entries(descriptors)) Object.defineProperty(view.Element.prototype,key,descriptor);
  view.XMLSerializer.prototype.serializeToString=serializeBefore;window.fetch=fetchBefore;
  ok(serializations===0 && mutations===0 && loads===0 && writes===0,'camera performs zero serialization, authored mutations, frame reloads and writes: '+JSON.stringify({serializations,mutations,loads,writes}));
  ok(JSON.stringify(snapshot())===JSON.stringify(before) && iframe.src===sourceUrl,'camera preserves DOM, styles, viewport and text line geometry');
  ok(JSON.stringify(window.NodevisionState)===state,'camera preserves workspace state');
  ok(JSON.stringify([history.length,JSON.stringify(history.state)])===JSON.stringify(historyBefore) && view.scrollX===0 && view.scrollY===0,'camera does not change browser history or root document scroll');
  if (new URLSearchParams(location.search).has('html-native')) {
    executePanelZoom(host,'geometric',{action:'set',zoom:2,clientX:linkAnchor.x,clientY:linkAnchor.y});
    wheel(doc.body,{ctrlKey:false,altKey:false,deltaX:20,deltaY:20});
    doc.addEventListener('click',event=>handleFileViewLinkClick(event,{sourcePath:'camera.html',isCurrent:()=>true,requireTrusted:true}),true);
    window.__htmlCameraNative={x,y};
    await new Promise((resolve,reject)=>{window.__htmlCameraNativeDone=resolve;setTimeout(()=>reject(Error('native link click timeout')),15000);});
    ok(window.selectedFilePath==='target.html','trusted zoomed link reaches guarded Notebook navigation: '+window.selectedFilePath);
  }
  executePanelZoom(host,'geometric',{action:'reset'});
  observer.disconnect();timings.htmlCameraAnchorMaxErrorCssPx=maxError;timings.htmlCameraSafety={serializations,mutations,loads,writes,dpr:devicePixelRatio};
  const oldDoc=doc;
  for(const kind of ['small','clean','fragmented']) {
    await load(html(kind),kind+'.html');const current=iframe.contentDocument, samples=[],transforms=[];
    let frames=0, running=true;const count=()=>{if(running){frames++;requestAnimationFrame(count);}};requestAnimationFrame(count);
    for(let i=0;i<90;i++){const start=performance.now();wheel(current.body,{altKey:false,shiftKey:true,deltaY:i%2?-8:8,clientX:150,clientY:100});samples.push(performance.now()-start);if(i%6===0)await tick();}
    running=false;
    for(let i=0;i<50;i++){const start=performance.now();executePanelZoom(host,'geometric',{action:'set',zoom:i%2?1:1.2,clientX:150,clientY:100});transforms.push(performance.now()-start);}
    timings['htmlCamera_'+kind]={handler:stats(samples),transform:stats(transforms),frames};
  }
  const last=iframe.contentDocument;oldDoc.body.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,ctrlKey:true,shiftKey:true,deltaY:-100}));
  ok(getPanelZoomState(host).zoom===1,'old document bridge removed on file switch');
  const beforeReload=last;const loaded=new Promise(resolve=>iframe.addEventListener('load',resolve,{once:true}));iframe.contentWindow.location.reload();await loaded;await tick();
  ok(iframe.contentDocument!==beforeReload && getPanelZoomState(host).zoom===1,'reload replaces bridge and resets camera');
  wheel(iframe.contentDocument.body,{altKey:false,shiftKey:true});ok(getPanelZoomState(host).zoom>1,'new document bridge works');
  host._dispose();ok(!getPanelZoomCapabilities(host).geometric && iframe.__nvZoomBridgeCleanup===null,'destroy releases camera and bridge');
  ok(iframe.style.transform==='' && host.style.overflow==='auto','destroy restores frame and viewport styles');
  host.remove();other.remove();
  const cross=panel(), foreign=document.createElement('iframe');foreign.style.cssText='width:100%;height:100%;border:0;display:block';cross.append(foreign);window.activeCell=cross;
  const crossLoaded=new Promise(resolve=>foreign.addEventListener('load',resolve,{once:true}));foreign.src=location.origin.replace('127.0.0.1','localhost')+'/Notebook/cross.html';await crossLoaded;
  const releaseCross=installHtmlFrameZoom(cross,foreign,{htmlViewer:true});
  ok(foreign.contentDocument===null && getPanelZoomCapabilities(cross).geometric && !getPanelZoomCapabilities(cross).semantic,'cross-origin frame exposes shell camera only');
  wheel(cross,{altKey:false,shiftKey:true,clientX:100,clientY:100});ok(getPanelZoomState(cross).zoom>1,'outer shell zoom works without frame access');
  releaseCross();cross.remove();
}

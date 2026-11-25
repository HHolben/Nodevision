(async()=>{
 const pause=ms=>new Promise(r=>setTimeout(r,ms));
 const checks=[],check=(value,message)=>{if(!value)throw Error(message);checks.push(message)};
 const form=document.querySelector('#login-form');form.elements.username.value='admin';form.elements.password.value='admin';form.requestSubmit();
 for(let i=0;i<400&&document.querySelector('#app-shell').classList.contains('hidden');i++)await pause(25);
 const created=[],gains=[],oldGain=AudioContext.prototype.createGain,old=AudioContext.prototype.createOscillator;
 AudioContext.prototype.createGain=function(){const node=oldGain.call(this);gains.push(node);return node};
 AudioContext.prototype.createOscillator=function(){const node=old.call(this);created.push(node);return node};
 const toolbar=await import('/panels/createToolbar.mjs');await toolbar.createToolbar();
 const workspace=await import('/panels/workspace.mjs'),tabs=await import('/panels/panelTabs.mjs');
 const cell=await workspace.replaceWorkspaceWithPanel('GraphicalEditor',{panelClass:'EditorPanel',filePath:'mixer.mid'});
 const first=cell.__nvPanelTabs.tabs.find(t=>t.tabId===cell.__nvPanelTabs.activeTabId),root=first.contentElement.querySelector('#midi-editor-root');
 const bytes=Array.from(new Uint8Array(window.getEditorMIDI())).join();
 const tools=window.NodevisionMIDITools;
 const showMenu=name=>{const wrapper=document.querySelector('[data-heading="'+name+'"]');wrapper?.dispatchEvent(new MouseEvent('mouseenter'));};showMenu('View');showMenu('Play Score');await pause(30);const seekInput=document.querySelector('[data-nv-midi-seek]');check(Boolean(seekInput&&!seekInput.disabled),'playback controls expose tick seek');seekInput.value='48';seekInput.dispatchEvent(new Event('change',{bubbles:true}));check(Math.abs(tools.status().tick-48)<.01,'seek control changes canonical tick');seekInput.value='0';seekInput.dispatchEvent(new Event('change',{bubbles:true}));
 tools.play();await pause(150);
 check(tools.status().status==='playing','real Web Audio transport starts');
 check(created.length>=6&&tools.status().activeVoices>=2,'simultaneous notes create independent voices');
 window.NodevisionState.activeActionHandler('midiInstrumentMixer');const mixer=root.querySelector('[data-midi-mixer]'),track0=mixer.querySelector('[data-midi-mixer-track="0"]'),slider=track0.querySelector('input[type=range]');slider.value='0';slider.dispatchEvent(new Event('input',{bubbles:true}));for(let i=0;i<50&&gains[2].gain.value>.05;i++)await pause(20);check(gains[2].gain.value<.05,'volume slider smoothly reduces track gain during playback');slider.value='100';slider.dispatchEvent(new Event('input',{bubbles:true}));for(let i=0;i<50&&gains[2].gain.value<.5;i++)await pause(20);check(gains[2].gain.value>.5,'track gain returns when volume is restored');track0.querySelector('[aria-label="Track 1 mute"]').click();for(let i=0;i<50&&gains[2].gain.value>.05;i++)await pause(20);check(gains[2].gain.value<.05,'mute silences the existing track gain during playback');track0.querySelector('[aria-label="Track 1 mute"]').click();
 
 const initial=created.length;const release=tools.preview(72);check(created.length>=initial+3,'audition uses polyphonic synthesis');release?.();
 tools.pause();check(tools.status().status==='paused'&&tools.status().activeVoices===0,'pause releases active voices');
 tools.seek(48);check(Math.abs(tools.status().tick-48)<.01,'transport seeks in MIDI ticks');
 tools.play();await pause(40);tools.stop();check(tools.status().status==='stopped'&&tools.status().activeVoices===0,'stop clears voices');
 const pianoKey=document.querySelector('[data-midi="60"]'), keyboardCell=pianoKey?.closest('.panel-cell'), insertToggle=keyboardCell?.querySelector('input[type=checkbox]');
 check(Boolean(pianoKey&&insertToggle),'virtual keyboard is available');insertToggle.checked=false;insertToggle.dispatchEvent(new Event('change',{bubbles:true}));const keyboardBefore=created.length;pianoKey.focus();pianoKey.dispatchEvent(new KeyboardEvent('keydown',{key:'a',code:'KeyA',bubbles:true,cancelable:true}));pianoKey.dispatchEvent(new KeyboardEvent('keyup',{key:'a',code:'KeyA',bubbles:true}));check(created.length>=keyboardBefore+3,'virtual keyboard auditions selected track instrument');
 
 check(bytes===Array.from(new Uint8Array(window.getEditorMIDI())).join(),'playback preserves canonical bytes');
 tools.play();await pause(30);await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:'mixer-second.mid',allowDuplicateTab:true});
 check(tools.status().status==='stopped'&&tools.status().activeVoices===0,'switching documents stops old transport');
 tabs.activatePanelTab(cell,first.tabId);check(window.NodevisionState.currentMode==='MIDIediting','MIDI mode returns on tab switch');
 const workloads=[];for(const count of [100,1000,10000,50000]){const tab=await window.__nvOpenPanelTab(cell,'GraphicalEditor','EditorPanel',{filePath:'midi-'+count+'.mid',allowDuplicateTab:true}),t=window.NodevisionMIDITools;const oscillatorBefore=created.length;window.__midiScoreProfile=[];const start=performance.now();t.play();await pause(70);const elapsed=performance.now()-start,voices=t.status().activeVoices,nodes=created.length-oscillatorBefore;check(voices<=128&&nodes<100,'bounded lookahead for '+count+' notes');check(!window.__midiScoreProfile.some(x=>['layout','mountVisible'].includes(x.stage)),'playback avoids score formatting '+count);window.__midiScoreProfile=null;t.stop();workloads.push({count,elapsed,voices,oscillators:nodes,heap:performance.memory?.usedJSHeapSize});tabs.closePanelTab(cell,tab.tabId,{force:true});}
 const {startSynthVoice}=await import('/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiSynthVoices.mjs');const rendered=[];
 for(const program of [0,9,12,42,52]){const offline=new OfflineAudioContext(1,22050,22050),voice=startSynthVoice(offline,offline.destination,{pitch:60,velocity:100,program,when:0});voice.release(.5);const buffer=await offline.startRendering(),samples=buffer.getChannelData(0);let peak=0,energy=0;for(const sample of samples){peak=Math.max(peak,Math.abs(sample));energy+=sample*sample}check(peak>.0001&&peak<1,'program '+program+' produces unclipped nonzero rendered audio');rendered.push({program,peak,energy});}
 check(new Set(rendered.map(value=>value.energy.toFixed(5))).size===5,'five synthetic programs render distinguishable signals');
 return {checks,oscillators:created.length,rendered,workloads};
})()

// Application-owned Arduino compile output. Source stays in its document session.
import { resolveToolbarActiveFilePath, normalizeToolbarFilePath } from '/panels/toolbarFileContext.mjs';
import { getOpenArduinoDocumentSnapshot } from '/PanelInstances/EditorPanels/GraphicalEditors/ArduinoDocumentSession.mjs';
import { assertIoTFirmwareCurrent } from '/PanelInstances/EditorPanels/GraphicalEditors/IoTFirmwareConsistency.mjs';
import { documentRevision } from '/utils/documentRevision.mjs';
import { apiJson } from './ArduinoFlashApi.mjs';
import { createArduinoDeviceCatalog } from '../DeviceManagement/ArduinoDeviceCatalog.mjs';

const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));
function currentPath() { return resolveToolbarActiveFilePath(); }
async function snapshotFor(path) {
  const open=await getOpenArduinoDocumentSnapshot(path);
  if (open !== null) return open;
  if (normalizeToolbarFilePath(window.__nvCodeEditorActivePath)===path && typeof window.monacoEditor?.getValue==='function') {
    const model=window.monacoEditor.getModel?.();
    if(!model || typeof model.getVersionId!=='function')throw Error('The active source revision is unavailable. Reopen the sketch.');
    return {text:window.monacoEditor.getValue(),version:model.getVersionId(),identity:model};
  }
  throw Error('Open the Arduino sketch in an editor before compiling.');
}
const sameSnapshot=(a,b)=>Boolean(a && b && a.identity===b.identity && a.version===b.version && a.text===b.text);
function button(text) { const item=document.createElement('button');item.type='button';item.textContent=text;return item; }
function label(text,control) { const item=document.createElement('label');item.textContent=text+' ';item.append(control);return item; }

export async function openArduinoRunPanel(action='compile') {
  const deviceMode=action==='flash' || action==='settings';
  const path=currentPath();
  if (!/(?:\.ino|\.nodevision\.iot\.cpp)$/i.test(path)) throw Error('Open an Arduino .ino or Nodevision IoT firmware document first.');
  let initial=await snapshotFor(path),source=initial.text;
  await assertIoTFirmwareCurrent(source, documentRevision);
  if (currentPath()!==path || !sameSnapshot(await snapshotFor(path),initial)) throw Error('The active document changed. Start the operation again.');
  const previous=document.querySelector('[data-nv-arduino-run]');
  if(previous?.__nvClose) previous.__nvClose(); else previous?.remove();
  const dialog=document.createElement('dialog');dialog.dataset.nvArduinoRun='1';dialog.setAttribute('aria-label','Arduino firmware tools');
  dialog.style.cssText='width:min(850px,90vw);max-height:85vh;color:var(--text-color,#eee);background:var(--panel-bg,#20252b);border:1px solid #7a8795;padding:18px;';
  const title=document.createElement('h2');title.textContent=action==='settings'?'Arduino hardware configuration':action==='flash'?'Flash Arduino firmware':'Compile Arduino firmware';
  const documentName=document.createElement('p');documentName.textContent=`Document: ${path}`;
  const status=document.createElement('p');status.setAttribute('role','status');status.textContent='Loading installed board configurations...';
  const board=document.createElement('select');board.setAttribute('aria-label','Board');board.disabled=true;
  const environment=document.createElement('select');environment.setAttribute('aria-label','Arduino installation');environment.disabled=true;
  const deviceStatus=document.createElement('p');deviceStatus.setAttribute('aria-label','Device discovery status');
  const manager=button('Board Manager');manager.addEventListener('click',async()=>{const {openArduinoBoardManager}=await import('./ArduinoBoardManager.mjs');await openArduinoBoardManager();});
  const compile=button('Compile'),cancel=button('Cancel compilation'),close=button('Close');compile.disabled=true;cancel.disabled=true;
  const port=document.createElement('select');port.setAttribute('aria-label','Serial port');
  const refresh=button('Refresh devices'),review=button('Review upload');review.disabled=true;
  const speed=document.createElement('select');speed.setAttribute('aria-label','Upload speed');for(const value of [115200,230400,460800,921600]){const option=document.createElement('option');option.value=String(value);option.textContent=`${value} baud`;speed.append(option);}
  const output=document.createElement('pre');output.setAttribute('aria-label','Arduino compiler output');output.style.cssText='white-space:pre-wrap;overflow:auto;min-height:12em;max-height:40vh;background:#101419;padding:10px;';
  const controls=document.createElement('div');controls.style.cssText='display:flex;gap:10px;flex-wrap:wrap;align-items:center;';controls.append(label('Arduino installation',environment),label('Board',board));if(deviceMode) controls.append(label('Upload speed',speed),label('Serial port',port),refresh,review);controls.append(compile,cancel,manager,close);
  const diagnostics=document.createElement('div');diagnostics.setAttribute('aria-label','Compiler diagnostics');
  dialog.append(title,documentName,controls,status,deviceStatus,diagnostics,output);document.body.append(dialog);dialog.showModal();
  const catalog=deviceMode?createArduinoDeviceCatalog():null;
  let activeJob=null, completedJob=null, activeReview=null, sequence=0, closed=false;
  const closePanel=()=>{closed=true;sequence++;catalog?.dispose();if(activeReview) void apiJson(`/api/arduino-flash/reviews/${encodeURIComponent(activeReview)}/cancel`,{method:'POST',body:'{}'}).catch(()=>{});dialog.close();dialog.remove();};
  dialog.__nvClose=closePanel;
  close.addEventListener('click',closePanel);dialog.addEventListener('cancel',event=>{event.preventDefault();closePanel();});
  cancel.addEventListener('click',async()=>{if (!activeJob) return;try {await apiJson(`/api/arduino-flash/compilations/${encodeURIComponent(activeJob)}/cancel`,{method:'POST',body:'{}'});status.textContent='Compilation cancellation requested.';} catch(error){status.textContent=error.message;}});
  async function run() {
    const runSequence=++sequence;activeJob=null;completedJob=null;review.disabled=true;compile.disabled=true;cancel.disabled=true;output.textContent='';diagnostics.replaceChildren();
    try {
      if (currentPath()!==path) throw Error('The active document changed. Reopen this tool for the active sketch.');
      const snapshot=await snapshotFor(path);source=snapshot.text;await assertIoTFirmwareCurrent(source,documentRevision);
      if (currentPath()!==path || !sameSnapshot(await snapshotFor(path),snapshot)) throw Error('The document changed during validation. Start compilation again.');
      const fqbn=board.value,environmentId=environment.value,uploadSpeed=Number(speed.value);if (!fqbn || !environmentId) throw Error('Select an Arduino installation and installed board.');
      localStorage.setItem('nodevision.arduino.board',fqbn);
      status.textContent='Preparing Arduino sketch...';
      const job=await apiJson('/api/arduino-flash/compile',{method:'POST',body:JSON.stringify({source,fqbn,environmentId,uploadSpeed})});
      if (closed || runSequence!==sequence) return;activeJob=job.id;cancel.disabled=false;
      let result=job;
      while (!closed && runSequence===sequence) {
        output.textContent=result.output || '';output.scrollTop=output.scrollHeight;
        status.textContent=result.status==='running'?'Compiling...':result.status==='completed'?'Compilation successful.':result.error || `Compilation ${result.status}.`;
        if (result.status!=='running') break;
        await pause(300);result=await apiJson(`/api/arduino-flash/compilations/${encodeURIComponent(job.id)}`);
      }
      if (!closed && result.status==='completed') {if(currentPath()!==path || board.value!==fqbn || environment.value!==environmentId || Number(speed.value)!==uploadSpeed || !sameSnapshot(await snapshotFor(path),snapshot)){status.textContent='Compilation succeeded, but the document or board settings changed. Compile again before uploading.';} else {completedJob={...result,source,fqbn,environmentId,speed:uploadSpeed,snapshot};if(deviceMode) {status.textContent=result.board.uploadSupported?'Compilation successful. Select a USB device and review the upload.':'Compilation successful. Physical upload is unsupported for this board or core version.';review.disabled=!port.value || !result.board.uploadSupported;}}}
      if(!closed && result.status==='failed') {
        const positions=[...new Set([...String(result.output || '').matchAll(/Sketch\.ino:(\d+):(\d+):/g)].map(match=>`${match[1]}:${match[2]}`))].slice(0,20);
        for(const position of positions){const link=button(`Go to line ${position.replace(':',', column ')}`);link.addEventListener('click',async()=>{
          try{if(currentPath()!==path || !sameSnapshot(await snapshotFor(path),snapshot))throw Error('The document changed after compilation. Compile again for current diagnostics.');
            const [line,column]=position.split(':').map(Number),{dispatchNodevisionCommand}=await import('/Commands/NodevisionCommandDispatcher.mjs');closePanel();const opened=await dispatchNodevisionCommand('arduino.openSource');if(opened?.ok===false)throw Error(opened.reason || 'Source editor unavailable.');
            for(let i=0;i<60;i++){const host=[...document.querySelectorAll('[data-nv-arduino-view="source"]')].find(node=>normalizeToolbarFilePath(node.dataset.nvGraphicalEditorPath)===path),editor=host?.querySelector('.monaco-editor-container')?.__nvArduinoMonaco;if(editor){editor.setPosition({lineNumber:line,column});editor.revealLineInCenter(line);editor.focus();return;}await pause(50);}
            throw Error('The source editor could not be opened.');
          }catch(error){if(closed)alert(error.message);else status.textContent=error.message;}
        });diagnostics.append(link);}
      }
    } catch(error) {if (!closed && runSequence===sequence) status.textContent=error.message || 'Compilation failed.';}
    finally {if (!closed && runSequence===sequence) {activeJob=null;cancel.disabled=true;compile.disabled=false;}}
  }
  compile.addEventListener('click',run);
  board.addEventListener('change',()=>{if(board.value)localStorage.setItem('nodevision.arduino.board',board.value);completedJob=null;review.disabled=true;if (!activeJob) status.textContent='Board selection changed. Compile the current document.';});
  speed.addEventListener('change',()=>{completedJob=null;review.disabled=true;status.textContent='Upload speed changed. Compile the current document.';});
  port.addEventListener('change',()=>{review.disabled=!completedJob?.board?.uploadSupported || !port.value;});
  async function refreshDevices() {
    review.disabled=true;port.replaceChildren();const blank=document.createElement('option');blank.value='';blank.textContent='Select a USB serial device';port.append(blank);
    try {await catalog.refresh();
      for(const item of catalog.list()) {const option=document.createElement('option');option.value=item.port;option.textContent=`${item.port} — ${item.manufacturer || 'USB serial'} (${item.vendorId}:${item.productId})`;port.append(option);}
      if(deviceMode)deviceStatus.textContent=port.options.length===1?'No USB serial devices found. Connect the board and refresh devices.':`${port.options.length-1} USB serial candidate(s) available.`;
    } catch(error) {if(deviceMode)deviceStatus.textContent=error.message || 'Device discovery failed.';}
  }
  refresh.addEventListener('click',refreshDevices);
  review.addEventListener('click',async event=>{
    if(!event.isTrusted || !completedJob || !port.value || activeReview)return;
    const popup=window.open('about:blank','_blank');if(!popup){status.textContent='Allow pop-ups to review the physical upload.';return;}
    try {popup.opener=null;} catch { /* The browser may already isolate the popup. */ }
    const selectedPort=port.value, chosen=completedJob;
    try {
      if(currentPath()!==path || board.value!==chosen.fqbn || environment.value!==chosen.environmentId || Number(speed.value)!==chosen.speed || !sameSnapshot(await snapshotFor(path),chosen.snapshot))throw Error('The document or board changed after compilation. Compile again.');
      await assertIoTFirmwareCurrent(chosen.source,documentRevision);
      const proposed=await apiJson('/api/arduino-flash/reviews',{method:'POST',body:JSON.stringify({jobId:chosen.id,digest:chosen.digest,port:selectedPort,fileName:path.split('/').at(-1)})});
      activeReview=proposed.id;
      if(closed)throw Error('Upload review cancelled.');
      const url=new URL(proposed.launchUrl);
      if(url.protocol!=='http:' || !/^nodevision-instrument-[a-f0-9]{32}\.localhost$/.test(url.hostname) || !url.port || !/^\/launch\/[a-f0-9]{64}$/.test(url.pathname) || url.search || url.hash)throw Error('Invalid upload review address.');
      popup.location.replace(url.href);review.disabled=true;status.textContent='Review identification and upload in the separate window.';
      while(!closed && activeReview===proposed.id) {
        if(currentPath()!==path || board.value!==chosen.fqbn || environment.value!==chosen.environmentId || Number(speed.value)!==chosen.speed || port.value!==selectedPort || !sameSnapshot(await snapshotFor(path),chosen.snapshot))throw Error('The document, board or device selection changed; upload cancelled.');
        const progress=await apiJson(`/api/arduino-flash/reviews/${encodeURIComponent(proposed.id)}/heartbeat`,{method:'POST',body:JSON.stringify({digest:chosen.digest})});
        if(['completed','failed','cancelled'].includes(progress.state)) {status.textContent=`Firmware review ${progress.state}.`;break;}
        await pause(500);
      }
    } catch(error) {status.textContent=error.message || 'Upload review failed.';if(activeReview)void apiJson(`/api/arduino-flash/reviews/${encodeURIComponent(activeReview)}/cancel`,{method:'POST',body:'{}'}).catch(()=>{});try{popup.close();}catch{}}
    finally {activeReview=null;review.disabled=!completedJob?.board?.uploadSupported || !port.value;}
  });
  if(deviceMode) void refreshDevices();
  try {
    const toolchain=await apiJson('/api/arduino-flash/toolchain');
    if (closed) return;
    for(const item of toolchain.environments.filter(item=>item.ok && item.boards)) {const option=document.createElement('option');option.value=item.id;option.textContent=`${item.label} — ${item.dataDirectory}`;environment.append(option);}
    const selectedEnvironment=localStorage.getItem('nodevision.arduino.environment');if([...environment.options].some(item=>item.value===selectedEnvironment))environment.value=selectedEnvironment;
    function populateBoards(){board.replaceChildren();const blank=document.createElement('option');blank.value='';blank.textContent='Select an installed board';board.append(blank);
      for(const item of toolchain.boards.filter(item=>item.environmentId===environment.value)){const option=document.createElement('option');option.value=item.fqbn;option.textContent=`${item.manufacturer || item.core} · ${item.name} — ${item.fqbn} (${item.coreVersion})${item.uploadSupported?'':' — compile only'}`;board.append(option);}
      const preferred=localStorage.getItem('nodevision.arduino.board') || 'esp32:esp32:esp32';if([...board.options].some(item=>item.value===preferred))board.value=preferred;
      completedJob=null;review.disabled=true;}
    environment.addEventListener('change',()=>{localStorage.setItem('nodevision.arduino.environment',environment.value);populateBoards();status.textContent='Installation changed. Select a board and compile.';});
    populateBoards();environment.disabled=false;board.disabled=false;compile.disabled=false;
    status.textContent=toolchain.boards.length?'Select a board and compile.':`No installed cores were found. Configure NODEVISION_ARDUINO_DATA_DIR or install a core in ${toolchain.persistentDirectory}.`;
    if(!toolchain.boards.length){const help=document.createElement('p');help.textContent='Install a board core using Arduino CLI and Espressif’s official package index, then reopen these tools. ';const link=document.createElement('a');link.href='https://docs.espressif.com/projects/arduino-esp32/en/latest/installing.html';link.target='_blank';link.rel='noopener noreferrer';link.textContent='Espressif installation instructions';help.append(link);dialog.insertBefore(help,output);}
    if (board.value && action!=='settings') void run();
  } catch(error) {if (!closed) status.textContent=error.message || 'Arduino toolchain unavailable.';}
}

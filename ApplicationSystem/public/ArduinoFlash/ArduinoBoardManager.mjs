import {apiJson} from './ArduinoFlashApi.mjs';
import {createArduinoDeviceCatalog} from '../DeviceManagement/ArduinoDeviceCatalog.mjs';

export async function openArduinoBoardManager() {
  document.querySelector('[data-nv-board-manager]')?.remove();
  const dialog=document.createElement('dialog');dialog.dataset.nvBoardManager='1';dialog.setAttribute('aria-label','Arduino Board Manager');
  dialog.style.cssText='width:min(850px,90vw);max-height:85vh;overflow:auto;background:var(--panel-bg,#20252b);color:var(--text-color,#eee);padding:18px;';
  const title=document.createElement('h2');title.textContent='Arduino Board Manager';
  const info=document.createElement('pre');info.style.whiteSpace='pre-wrap';info.textContent='Checking Arduino CLI...';
  const label=document.createElement('label');label.textContent='Preferred installation ';
  const select=document.createElement('select');select.setAttribute('aria-label','Preferred Arduino installation');label.append(select);
  const status=document.createElement('p');status.setAttribute('role','status');
  const devices=document.createElement('p');devices.setAttribute('aria-label','Device discovery status');
  const refresh=document.createElement('button');refresh.textContent='Refresh toolchains and devices';
  const close=document.createElement('button');close.textContent='Close';
  const install=document.createElement('details');const summary=document.createElement('summary');summary.textContent='Install a supported ESP32 core';
  const instructions=document.createElement('p');instructions.textContent='Install explicitly in a persistent Nodevision-managed directory using the official Espressif package index. This does not change your existing Arduino installation. Run from the Nodevision repository root:';
  const commands=document.createElement('pre');commands.style.whiteSpace='pre-wrap';commands.textContent='export ARDUINO_DIRECTORIES_DATA="$PWD/UserData/Arduino/data"\nexport ARDUINO_DIRECTORIES_DOWNLOADS="$PWD/UserData/Arduino/downloads"\nexport ARDUINO_DIRECTORIES_USER="$PWD/UserData/Arduino/sketchbook"\n./ApplicationSystem/bin/arduino-cli core update-index --additional-urls https://espressif.github.io/arduino-esp32/package_esp32_index.json\n./ApplicationSystem/bin/arduino-cli core install esp32:esp32@3.3.8 --additional-urls https://espressif.github.io/arduino-esp32/package_esp32_index.json';
  install.append(summary,instructions,commands);
  dialog.append(title,label,refresh,close,status,devices,info,install);document.body.append(dialog);dialog.showModal();
  const catalog=createArduinoDeviceCatalog();let closed=false;
  function cleanup(){if(closed)return;closed=true;catalog.dispose();dialog.close();dialog.remove();}
  close.addEventListener('click',cleanup);dialog.addEventListener('cancel',event=>{event.preventDefault();cleanup();});
  select.addEventListener('change',()=>{localStorage.setItem('nodevision.arduino.environment',select.value);status.textContent='Preferred installation saved. Reopen Compile or Flash to use it.';});
  async function load(){
    status.textContent='Checking installations...';
    const deviceCheck=(async()=>{try{await catalog.refresh();const ports=catalog.list();devices.textContent=ports.length?`USB serial discovery: ${ports.map(p=>`${p.port} (${p.vendorId}:${p.productId})`).join(', ')}`:'USB serial discovery: no USB devices found.';}catch(error){devices.textContent=`USB serial discovery: ${error.message}`;}})();
    try{const result=await apiJson('/api/arduino-flash/toolchain');if(closed)return;
      select.replaceChildren();for(const env of result.environments){const option=document.createElement('option');option.value=env.id;option.disabled=!env.ok || !env.boards;option.textContent=`${env.label} — ${env.dataDirectory}${env.ok?'':` — ${env.error}`}`;select.append(option);}
      const preferred=localStorage.getItem('nodevision.arduino.environment');if([...select.options].some(option=>option.value===preferred&&!option.disabled))select.value=preferred;
      const lines=[`CLI: ${result.cli}`,`Version: ${result.version}`,'','Installations:'];
      for(const env of result.environments){lines.push(`${env.label}: ${env.dataDirectory} — ${env.ok?`${env.boards} targets`:`error: ${env.error}`}`);for(const core of result.cores.filter(c=>c.environmentId===env.id))lines.push(`  ${core.id} ${core.version}`);}
      lines.push('','Available compilation targets:');for(const board of result.boards)lines.push(`${board.environmentLabel}: ${board.name} — ${board.fqbn} (${board.coreVersion})${board.uploadSupported?' — flashing supported':' — compile only'}`);
      info.textContent=lines.join('\n');status.textContent=result.boards.length?'Select the preferred installation.':'No usable installed boards found. See installation instructions below.';
    }catch(error){status.textContent=error.message;info.textContent='Toolchain inventory unavailable. Check ARDUINO_CLI and package configuration.';}await deviceCheck;
  }
  refresh.addEventListener('click',load);await load();
}

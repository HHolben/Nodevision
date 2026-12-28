export default async function openArduinoBoardManager() {
  try { const manager=await import('/ArduinoFlash/ArduinoBoardManager.mjs');await manager.openArduinoBoardManager(); }
  catch(error) { alert(error.message || 'Unable to open Arduino Board Manager.'); }
}

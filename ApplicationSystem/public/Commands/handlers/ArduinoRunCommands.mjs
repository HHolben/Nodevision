import { openArduinoRunPanel } from '/ArduinoFlash/ArduinoRunPanel.mjs';
import { openArduinoSerialPanel } from '/ArduinoFlash/ArduinoSerialPanel.mjs';
export async function arduinoRunCommand(_args,{commandId}) {
  try { if(commandId==='arduino.serialMonitor') await openArduinoSerialPanel(); else await openArduinoRunPanel(commandId==='arduino.flash'?'flash':'compile');return {ok:true}; }
  catch(error) { alert(error.message || 'Arduino operation failed.');return {ok:false,reason:error.message}; }
}

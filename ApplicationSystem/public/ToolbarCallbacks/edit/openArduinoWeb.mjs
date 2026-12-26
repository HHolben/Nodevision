import { dispatchNodevisionCommand } from '/Commands/NodevisionCommandDispatcher.mjs';
export default async function openArduinoWeb() { const result = await dispatchNodevisionCommand('arduino.openWeb'); if (!result.ok) alert(result.reason); }

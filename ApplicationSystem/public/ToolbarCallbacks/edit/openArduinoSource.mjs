import { dispatchNodevisionCommand } from '/Commands/NodevisionCommandDispatcher.mjs';
export default async function openArduinoSource() { const result = await dispatchNodevisionCommand('arduino.openSource'); if (!result.ok) alert(result.reason); }

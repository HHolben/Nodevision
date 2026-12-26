import { dispatchNodevisionCommand } from '/Commands/NodevisionCommandDispatcher.mjs';
export default async function openArduinoLogic() { const result = await dispatchNodevisionCommand('arduino.openLogic'); if (!result.ok) alert(result.reason); }

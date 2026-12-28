// Route the legacy File menu entry through the shared, authorized flash flow.
import { dispatchNodevisionCommand } from '/Commands/NodevisionCommandDispatcher.mjs';
export default async function flashBoard() { await dispatchNodevisionCommand('arduino.flash'); }

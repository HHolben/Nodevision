import { dispatchNodevisionCommand } from "/Commands/NodevisionCommandDispatcher.mjs";
export default async function arduinoFlash() { await dispatchNodevisionCommand("arduino.flash"); }

import { dispatchNodevisionCommand } from "/Commands/NodevisionCommandDispatcher.mjs";
export default async function arduinoCompile() { await dispatchNodevisionCommand("arduino.compile"); }

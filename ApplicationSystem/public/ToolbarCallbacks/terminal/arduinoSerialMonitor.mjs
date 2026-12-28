import { dispatchNodevisionCommand } from "/Commands/NodevisionCommandDispatcher.mjs";
export default async function arduinoSerialMonitor() { await dispatchNodevisionCommand("arduino.serialMonitor"); }

// Route mapped commands only to the currently active IoT document instance.
export function iotCommand(_args, { commandId }) {
  const context = globalThis.window?.NodevisionIoTContext;
  if (!context?.isActive?.()) return { ok:false, reason:'Open an IoT firmware document.' };
  const action = commandId.slice('iot.'.length);
  return { ok:Boolean(context[action]?.()) };
}

export async function insertWebpageCommand() {
  const context = globalThis.window?.NodevisionIoTContext;
  if (!context?.isActive?.()) return { ok:false, reason:'Open an Arduino firmware document.' };
  return { ok:Boolean(await context.insertWebpage?.()) };
}

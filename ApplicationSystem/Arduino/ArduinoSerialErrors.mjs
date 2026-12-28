// Only explicitly classified messages may cross the isolated review boundary.
export function serialError(code, message) {
  const error=new Error(message);error.code=code;error.publicSerialMessage=message;return error;
}
export function classifySerialError(error, fallback='The serial backend failed to start. Check Arduino CLI and try again.') {
  if(error?.publicSerialMessage)return error;
  const detail=String(error?.message || error || '');
  if(error?.code==='SERIALPORT_UNAVAILABLE')return serialError('NATIVE_UNAVAILABLE','Native serial support is unavailable. The Arduino CLI monitor will be tried instead.');
  if(error?.code==='EACCES' || error?.code==='EPERM' || /permission denied|access denied|operation not permitted/i.test(detail))return serialError('PERMISSION_DENIED','Permission to open the serial port was denied. Check the device permissions and group membership.');
  if(error?.code==='EBUSY' || /resource busy|device or resource busy|port is busy|already (?:in use|open)/i.test(detail))return serialError('PORT_BUSY','The serial port is already in use. Close other serial monitors and try again.');
  if(/no monitor available|monitor.*(?:not installed|not found|unavailable)/i.test(detail))return serialError('MONITOR_UNAVAILABLE','Native serial support is unavailable and Arduino CLI serial monitoring is unavailable in this installation. Select an Arduino environment with the built-in serial-monitor tool in Board Manager.');
  if(error?.code==='ENOENT' || /not found|no such file|does not exist/i.test(detail))return serialError('PORT_UNAVAILABLE','The serial port is unavailable. Reconnect the device and refresh the device list.');
  return serialError('BACKEND_FAILED',fallback);
}

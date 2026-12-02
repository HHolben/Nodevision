// Nodevision/ApplicationSystem/ServerOscilloscope.js
// This retired entry point fails closed because its WebSocket had no authentication and opened a serial device at startup.

console.error('The legacy oscilloscope server is disabled: it exposed unauthenticated device data. Use a separately reviewed authenticated replacement.');
process.exitCode = 1;

// Deterministic USBTMC byte-stream simulator; never opens a physical device.
// Response framing and query names follow Tektronix programmer manual 077-0738-00,
// especially CURVE?, WFMOUTPRE?, DATA:SOURCE/START/STOP and ACQUIRE:STATE.
// This is a test fixture, not evidence of compatibility with a physical scope.
import { createTrustedUsbTmcOpener } from '../TrustedUsbTmcOpener.mjs';

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
let nextDevice = 810000;
function waitForAbort(signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(Error('Simulated USBTMC operation cancelled or timed out.'));
    signal?.addEventListener('abort', abort, { once: true }); if (signal?.aborted) abort();
  });
}
function waitDelay(ms, signal) {
  return new Promise((resolve, reject) => {
    const done = () => { signal?.removeEventListener('abort', abort); resolve(); };
    const timer = setTimeout(done, ms);
    const abort = () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); reject(Error('Simulated USBTMC operation cancelled or timed out.')); };
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
  });
}

function validConfig(config) {
  const finite = key => Number.isFinite(config[key]);
  if (!Number.isSafeInteger(config.frames) || config.frames < 1 || config.frames > 4_000_000 ||
      !finite('interval') || config.interval <= 0 || !finite('xZero') || !finite('yMultiplier') || config.yMultiplier <= 0 ||
      !finite('yOffset') || !finite('yZero') || !finite('amplitude') || config.amplitude < 0 ||
      !finite('dc') || !Number.isSafeInteger(config.period) || config.period < 2 ||
      !['sine', 'square', 'triangle', 'dc'].includes(config.shape) || !/^CH[1-4]$/.test(config.channel) ||
      ![1, 2].includes(config.bytesPerPoint) || !['MSB', 'LSB'].includes(config.byteOrder) ||
      !['RI', 'RP'].includes(config.format) || !['RIBINARY', 'RPBINARY', 'SRIBINARY', 'SRPBINARY', 'ASCII'].includes(config.transferEncoding) || !['0', '1'].includes(config.state) ||
      !Number.isSafeInteger(config.start) || config.start < 1 || !Number.isSafeInteger(config.stop) || config.stop < config.start ||
      !Number.isSafeInteger(config.recordLength) || config.recordLength < config.frames || config.start > config.recordLength ||
      Math.min(config.stop, config.recordLength) - config.start + 1 !== config.frames || !/^[\x20-\x7e]{1,60}$/.test(config.serial) ||
      !/^[\x20-\x7e]{1,60}$/.test(config.firmware) || !Number.isSafeInteger(config.acquisitionCount) || config.acquisitionCount < 0) {
    throw TypeError('Invalid simulated DPO2004B configuration.');
  }
  if (typeof config.channel1Displayed !== 'boolean' || !['FULL', 'REDUCED'].includes(config.resolution) || !['COMPOSITE_YT', 'COMPOSITE_ENV', 'SINGULAR_YT'].includes(config.composition) || typeof config.availableComposition !== 'string' || !/^(?:COMPOSITE_YT|COMPOSITE_ENV|SINGULAR_YT)(?:,(?:COMPOSITE_YT|COMPOSITE_ENV|SINGULAR_YT))*$/.test(config.availableComposition) || typeof config.responseHeaders !== 'boolean' || typeof config.abbreviatedHeaders !== 'boolean' ||
      !Number.isSafeInteger(config.maxReadChunk) || config.maxReadChunk < 1 || config.maxReadChunk > 65536 ||
      !Number.isSafeInteger(config.responseDelayMs) || config.responseDelayMs < 0 || config.responseDelayMs > 60000) throw TypeError('Invalid simulated USBTMC response behavior.');
  const min = config.format === 'RI' ? -(2 ** (8 * config.bytesPerPoint - 1)) : 0;
  const max = config.format === 'RI' ? 2 ** (8 * config.bytesPerPoint - 1) - 1 : 2 ** (8 * config.bytesPerPoint) - 1;
  if (config.dc - config.amplitude < min || config.dc + config.amplitude > max) throw TypeError('Simulated signal exceeds encoding range.');
}
function sample(config, index) {
  const phase = (index % config.period) / config.period;
  const wave = config.shape === 'sine' ? Math.sin(2 * Math.PI * phase) : config.shape === 'square' ? (phase < .5 ? 1 : -1) : config.shape === 'triangle' ? (phase < .25 ? 4 * phase : phase < .75 ? 2 - 4 * phase : 4 * phase - 4) : 0;
  return Math.round(config.dc + config.amplitude * wave);
}
function binary(config) {
  const payload = new Uint8Array(config.frames * config.bytesPerPoint), view = new DataView(payload.buffer);
  for (let i = 0; i < config.frames; i++) {
    const value = sample(config, i + config.start - 1);
    if (config.bytesPerPoint === 1) config.format === 'RI' ? view.setInt8(i, value) : view.setUint8(i, value);
    else config.format === 'RI' ? view.setInt16(i * 2, value, config.byteOrder === 'LSB') : view.setUint16(i * 2, value, config.byteOrder === 'LSB');
  }
  const length = String(payload.length), head = encoder.encode(`#${length.length}${length}`), block = new Uint8Array(head.length + payload.length + 1);
  block.set(head); block.set(payload, head.length); block[block.length - 1] = 10; return block;
}

/**
 * Fixture API: {endpoint, discovery, makeOpener, configure, setReply, setFault,
 * disconnect, reconnect, replace, commands, opened, closed}. makeOpener has the
 * same dependency signature as createLinuxUsbTmcEndpointOpener. The returned
 * backend is used with the production framed exchange and instrument transport.
 */
export function createSimulatedTekDpo2004b(options = {}) {
  const defaults = { frames: 100000, interval: 4e-9, xZero: -.0002, yMultiplier: .01, yOffset: 0, yZero: 0,
    amplitude: 80, dc: 0, period: 100, shape: 'sine', channel: 'CH1', bytesPerPoint: 1,
    byteOrder: 'MSB', format: 'RI', transferEncoding: 'RIBINARY', state: '0', start: 1, serial: 'SIMULATED', firmware: 'SIM-1.0', acquisitionCount: 1,
    channel1Displayed: true, resolution: 'FULL', composition: 'COMPOSITE_YT', availableComposition: 'COMPOSITE_YT', responseHeaders: false, abbreviatedHeaders: false, maxReadChunk: 65536, responseDelayMs: 0 };
  let config = { ...defaults, ...options };
  config.stop ??= config.start + config.frames - 1;
  config.recordLength ??= config.stop;
  validConfig(config);
  let connected = true, generation = 0, opened = 0, closed = 0, deviceNumber = nextDevice++;
  const selectionId = deviceNumber.toString(16).padStart(48, '0');
  function makeEndpoint() {
    return Object.freeze({ name: 'usbtmc0', node: '/dev/usbtmc0', driver: 'usbtmc', interfaceNumber: '00',
      nodeDevice: 100, nodeInode: deviceNumber, deviceNumber, devicePath: '/sys/devices/simulated', vendor: '0699', product: '039b', serial: config.serial });
  }
  let endpoint = makeEndpoint();
  const commands = [], overrides = new Map(), faults = new Map();
  const discovery = Object.freeze({ resolve: async id => {
    if ((id !== 'simulated-selection' && id !== selectionId) || !connected) throw Error('Simulated USBTMC device disconnected or selection expired.');
    return endpoint;
  } });
  const query = command => {
    const replies = { '*IDN?': `TEKTRONIX,DPO2004B,${config.serial},${config.firmware}`, 'ACQUIRE:STATE?': config.state,
      'ACQUIRE:NUMACQ?': String(config.acquisitionCount), 'DATA:SOURCE?': config.channel, 'DATA:ENCDG?': config.transferEncoding, 'DATA:START?': String(config.start),
      'DATA:STOP?': String(config.stop), 'DATA:WIDTH?': String(config.bytesPerPoint), 'DATA:RESOLUTION?': config.resolution,
      'DATA:COMPOSITION?': config.composition, 'DATA:COMPOSITION:AVAILABLE?': config.availableComposition, 'SELECT:CH1?': config.channel1Displayed ? '1' : '0', '*OPC?': '1',
      'WFMOUTPRE:RECORDLENGTH?': String(config.recordLength),
      'WFMOUTPRE:NR_PT?': String(config.frames), 'WFMOUTPRE:BYT_NR?': String(config.bytesPerPoint), 'WFMOUTPRE:BN_FMT?': config.format,
      'WFMOUTPRE:BYT_OR?': config.byteOrder, 'WFMOUTPRE:PT_FMT?': 'Y', 'WFMOUTPRE:PT_OFF?': '0',
      'WFMOUTPRE:PT_ORDER?': 'LINEAR', 'WFMOUTPRE:XINCR?': String(config.interval), 'WFMOUTPRE:XZERO?': String(config.xZero),
      'WFMOUTPRE:XUNIT?': '"s"', 'WFMOUTPRE:YMULT?': String(config.yMultiplier), 'WFMOUTPRE:YOFF?': String(config.yOffset),
      'WFMOUTPRE:YZERO?': String(config.yZero), 'WFMOUTPRE:YUNIT?': '"V"', 'WFMOUTPRE:ENCDG?': config.transferEncoding === 'ASCII' ? 'ASC' : 'BIN' };
    if (command === 'CURVE?') return binary(config);
    if (!Object.hasOwn(replies, command)) throw Error(`Unsupported simulated query: ${command}`);
    return replies[command];
  };
  function makeOpener({ discovery: passedDiscovery = discovery, endpointId = 'simulated-selection', authorize = () => true, deploymentAccepted = () => true, allowTransferSetup = false } = {}) {
    return createTrustedUsbTmcOpener({ discovery: passedDiscovery, endpointId, authorize: () => authorize() === true && deploymentAccepted() === true,
      openDescriptor: async () => {
        if (!connected) throw Error('Simulated USBTMC device disconnected.');
        return { fd: 42, close: async () => {} };
      },
      statDescriptor: async () => ({ isCharacterDevice: () => true, dev: endpoint.nodeDevice, ino: endpoint.nodeInode, rdev: endpoint.deviceNumber }),
      createBackend: async () => {
        const openedGeneration = generation; opened++; let isClosed = false, response = new Uint8Array(), cursor = 0, pendingFault;
        const check = signal => { if (isClosed || signal?.aborted) throw Error('Simulated USBTMC operation cancelled or closed.'); if (!connected || generation !== openedGeneration) throw Error('Simulated USBTMC device disconnected.'); };
        return {
          async write(bytes, { signal } = {}) {
            check(signal); const text = decoder.decode(bytes);
            if (!text.endsWith('\n') || (!/^[*A-Z0-9_:?]+\?\n$/.test(text) && !/^DATA:(?:SOURCE CH1|ENCDG RIBINARY|START 1|STOP (?:[1-9][0-9]{0,4}|100000))\n$/.test(text))) throw Error('Simulator accepts predefined queries and reviewed transfer setup only.');
            const command = text.slice(0, -1); commands.push(command); pendingFault = faults.get(command);
            if (!command.endsWith('?') && !allowTransferSetup) throw Error('Simulated transfer setup is not authorized.');
            if (pendingFault === 'disconnect') { connected = false; generation++; check(signal); }
            if (pendingFault === 'timeout') return await waitForAbort(signal);
            // Transport success does not imply that the instrument accepted a setting.
            if (pendingFault === 'reject' && !command.endsWith('?')) return;
            if (command === 'DATA:SOURCE CH1') { config = { ...config, channel: 'CH1' }; return; }
            if (command === 'DATA:ENCDG RIBINARY') { config = { ...config, transferEncoding: 'RIBINARY', format: 'RI', byteOrder: 'MSB' }; return; }
            if (command === 'DATA:START 1') { config = { ...config, xZero: config.xZero - (config.start - 1) * config.interval, start: 1, frames: Math.min(config.stop, config.recordLength) }; return; }
            if (command.startsWith('DATA:STOP ')) { const requested = Number(command.slice('DATA:STOP '.length)); const stop = pendingFault && typeof pendingFault === 'object' && pendingFault.clampTo !== undefined ? pendingFault.clampTo : requested; config = { ...config, stop, frames: Math.min(stop, config.recordLength) - config.start + 1 }; return; }
            let value = overrides.has(command) ? overrides.get(command) : query(command);
            if (typeof value === 'function') value = value({ command, config: { ...config }, calls: commands.filter(item => item === command).length });
            if (pendingFault === 'malformed') value = command === 'CURVE?' ? new Uint8Array([35, 49, 50, 0, 10]) : 'not-a-valid-response';
            if (pendingFault === 'truncated' && value instanceof Uint8Array) value = value.slice(0, Math.max(0, value.length - 4));
            if (pendingFault === 'incorrect-length' && command === 'CURVE?' && value instanceof Uint8Array) { value = value.slice(); value[2] = 57; }
            if (config.responseHeaders && !command.startsWith('*')) {
              const header = config.abbreviatedHeaders ? command.replace(/^ACQUIRE:/, 'ACQ:').replace(/^WFMOUTPRE:/, 'WFMO:').replace(/^CURVE\?$/, 'CURV?').replace(':NUMACQ?', ':NUMAC?').replace(':SOURCE?', ':SOU?').replace(':START?', ':STAR?').replace(':ENCDG?', ':ENC?').slice(0, -1) : command.slice(0, -1);
              const prefix = encoder.encode(`:${header} `);
              if (value instanceof Uint8Array) { const combined = new Uint8Array(prefix.length + value.length); combined.set(prefix); combined.set(value, prefix.length); value = combined; }
              else value = `${decoder.decode(prefix)}${value}`;
            }
            response = value instanceof Uint8Array ? value.slice() : encoder.encode(`${value}\n`); cursor = 0;
          },
          async read({ signal, maxBytes } = {}) {
            check(signal);
            if (pendingFault === 'timeout') return await waitForAbort(signal);
            if (config.responseDelayMs > 0) await waitDelay(config.responseDelayMs, signal);
            check(signal);
            const end = Math.min(response.length, cursor + Math.min(maxBytes, config.maxReadChunk)), chunk = response.slice(cursor, end); cursor = end; return chunk;
          },
          async close() { if (!isClosed) { isClosed = true; closed++; } }
        };
      } });
  }
  return Object.freeze({
    get endpoint() { return endpoint; }, selectionId, discovery, makeOpener,
    configure(patch) {
      const next = { ...config, ...patch };
      // Keep the transfer window coherent when a fixture changes its length.
      if (patch.frames !== undefined && patch.stop === undefined) next.stop = next.start + next.frames - 1;
      if (patch.recordLength === undefined && next.recordLength < next.stop) next.recordLength = next.stop;
      validConfig(next); config = next;
    },
    setReply(command, value) { if (value === undefined) overrides.delete(command); else overrides.set(command, value); },
    setFault(command, fault) { if (fault == null) faults.delete(command); else if (['timeout', 'disconnect', 'malformed', 'reject', 'truncated', 'incorrect-length'].includes(fault) || (fault && Number.isSafeInteger(fault.clampTo) && fault.clampTo >= 1 && fault.clampTo <= 100000)) faults.set(command, fault); else throw TypeError('Unknown simulated fault.'); },
    disconnect() { if (connected) { connected = false; generation++; } },
    reconnect() { if (!connected) { connected = true; generation++; } },
    replace({ serial = 'SIMULATED-REPLACEMENT' } = {}) { config = { ...config, serial }; validConfig(config); generation++; deviceNumber = nextDevice++; endpoint = makeEndpoint(); connected = true; },
    get commands() { return [...commands]; }, get opened() { return opened; }, get closed() { return closed; }, get connected() { return connected; }
  });
}

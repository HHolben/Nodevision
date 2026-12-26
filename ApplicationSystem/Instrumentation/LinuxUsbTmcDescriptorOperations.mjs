// Nodevision/ApplicationSystem/Instrumentation/LinuxUsbTmcDescriptorOperations.mjs
// Provide gated Linux descriptor operations to the trusted opener.
import { constants } from 'node:fs';
import { open, readFile } from 'node:fs/promises';
import { createLinuxUsbTmcFdBackend } from './LinuxUsbTmcFdBackend.mjs';
import { createTrustedUsbTmcOpener } from './TrustedUsbTmcOpener.mjs';

export function createLinuxUsbTmcDescriptorOperations({ deploymentAccepted = () => false, openFile = open, readInfo = readFile, createBackend = createLinuxUsbTmcFdBackend, simulatedDescriptor = false, allowTransferSetup = false, allowAfgOutput = false } = {}) {
  if (typeof deploymentAccepted !== 'function' || typeof openFile !== 'function' || typeof readInfo !== 'function' || typeof createBackend !== 'function' || typeof simulatedDescriptor !== 'boolean') throw TypeError('Invalid Linux USBTMC descriptor dependencies.');
  const check = signal => { if (signal?.aborted || deploymentAccepted() !== true) throw Error('Physical USBTMC deployment is not accepted.'); };
  return Object.freeze({
    async openDescriptor(path, { noFollow, closeOnExec, signal } = {}) {
      check(signal);
      if (process.platform !== 'linux' || !/^\/dev\/usbtmc(?:0|[1-9][0-9]{0,5})$/.test(path) || noFollow !== true || closeOnExec !== true || !Number.isInteger(constants.O_NOFOLLOW)) throw Error('Invalid USBTMC descriptor request.');
      const file = await openFile(path, constants.O_RDWR | constants.O_NOFOLLOW);
      try {
        check(signal);
        if (file && Number.isSafeInteger(file.fd) && file.fd >= 0 && typeof file.close !== 'function') throw Object.assign(new Error('USBTMC file handle has no confirmed cleanup.'), { cleanupFailed: true });
        if (!file || !Number.isSafeInteger(file.fd) || file.fd < 3 || typeof file.close !== 'function') throw Error('Invalid USBTMC file handle.');
        const info = await readInfo(`/proc/self/fdinfo/${file.fd}`, 'utf8'), flags = /^flags:\s*([0-7]+)$/m.exec(info);
        if (!flags || !(parseInt(flags[1], 8) & 0o2000000)) throw Error('Close-on-exec descriptor status is unconfirmed.');
        check(signal); return file;
      } catch (error) {
        if (typeof file?.close === 'function') {
          try { await file.close(); }
          catch (cleanupError) { throw Object.assign(new AggregateError([error, cleanupError], 'USBTMC descriptor validation failed and cleanup is unconfirmed.'), { cleanupFailed: true }); }
        }
        throw error;
      }
    },
    async statDescriptor(file) { if (!file || typeof file.stat !== 'function') throw TypeError('Descriptor stat unavailable.'); return file.stat(); },
    createBackend(options) { return createBackend({ ...options, requireUsbTmc: !simulatedDescriptor, allowTransferSetup, allowAfgOutput }); }
  });
}

export function createLinuxUsbTmcEndpointOpener({ discovery, endpointId, authorize, ...options } = {}) {
  return createTrustedUsbTmcOpener({ discovery, endpointId, authorize, ...createLinuxUsbTmcDescriptorOperations(options) });
}

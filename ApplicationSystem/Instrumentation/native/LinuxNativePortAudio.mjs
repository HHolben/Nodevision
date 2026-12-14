// Nodevision/ApplicationSystem/Instrumentation/native/LinuxNativePortAudio.mjs
// This module composes the explicit Linux PortAudio worker and native discovery provider.
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createNativePortAudioDiscovery } from './NativePortAudioDiscovery.mjs';

const enumerationScript = fileURLToPath(new URL('../../../scripts/instrumentation/microphone_reference.py', import.meta.url));
const workerPath = fileURLToPath(new URL('../../../scripts/instrumentation/portaudio_stream_worker.py', import.meta.url));
const permittedEnvironment = new Set(['HOME', 'XDG_RUNTIME_DIR', 'PULSE_SERVER', 'PIPEWIRE_REMOTE', 'DBUS_SESSION_BUS_ADDRESS']);

// The caller supplies a protected service environment; no process runs until a
// separately authorized discovery or acquisition is requested by the host.
export function createLinuxNativePortAudio({ environment = {}, alsaConfig, pluginDirectory, monitorFactory, execute = execFile, launch = spawn } = {}) {
  if (process.platform !== 'linux' || typeof execute !== 'function' || typeof launch !== 'function' || !environment || typeof environment !== 'object' || Array.isArray(environment)) throw TypeError('A Linux host and explicit service environment are required.');
  const env = { PATH: '/usr/bin:/bin', LANG: 'C', PYTHONNOUSERSITE: '1' };
  if (alsaConfig !== undefined) {
    if (!['/etc/nodevision-instrumentation/usb-audio-alsa.conf', '/etc/nodevision-instrumentation/p2-clocked-alsa.conf'].includes(alsaConfig)) throw TypeError('An explicitly reviewed ALSA configuration is required.');
    env.ALSA_CONFIG_PATH = alsaConfig;
  }
  if (pluginDirectory !== undefined) {
    if (alsaConfig !== '/etc/nodevision-instrumentation/p2-clocked-alsa.conf' || pluginDirectory !== '/opt/nodevision-instrumentation/p2-audio') throw TypeError('The qualification ALSA plugin directory is invalid.');
    env.ALSA_PLUGIN_DIR = pluginDirectory;
  }
  for (const [key, value] of Object.entries(environment)) {
    if (!permittedEnvironment.has(key) || typeof value !== 'string' || !value || value.length > 4096 || value.includes('\0')) throw TypeError('Invalid PortAudio service environment.');
    env[key] = value;
  }
  const enumerate = () => new Promise((resolve, reject) => {
    execute('/usr/bin/python3', [enumerationScript, 'list'], { env, timeout: 5000, maxBuffer: 1024 * 1024 }, (error, stdout) => {
      if (error) return reject(Error('PortAudio discovery process failed.', { cause: error }));
      try { resolve(JSON.parse(stdout)); } catch (cause) { reject(Error('Invalid PortAudio discovery response.', { cause })); }
    });
  });
  const spawnProcess = (command, args, options) => {
    if (command !== 'python3' || !Array.isArray(args) || args[0] !== workerPath || options?.stdio?.join(',') !== 'pipe,pipe,pipe') throw Error('Invalid PortAudio worker invocation.');
    return launch('/usr/bin/python3', args, { stdio: ['pipe', 'pipe', 'pipe'], env });
  };
  return createNativePortAudioDiscovery({ enumerate, spawnProcess, workerPath, monitorFactory });
}

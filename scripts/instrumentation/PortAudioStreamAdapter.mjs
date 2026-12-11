// Trusted Node host supplies the worker launcher; the adapter itself is shared.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createPortAudioStreamAdapter as shared } from "../../ApplicationSystem/public/DeviceManagement/PortAudioStreamAdapter.mjs";
const worker = fileURLToPath(new URL("./portaudio_stream_worker.py", import.meta.url));
export function createPortAudioStreamAdapter(options = {}) { return shared({ ...options, spawnProcess: options.spawnProcess || spawn, workerPath: worker }); }

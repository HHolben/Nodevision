// Trusted Node host supplies its worker launcher to the shared enrollment.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { registerPortAudioCapture as shared } from "../../ApplicationSystem/public/DeviceManagement/PortAudioTrustedCapture.mjs";
const worker = fileURLToPath(new URL("./portaudio_stream_worker.py", import.meta.url));
export function registerPortAudioCapture(trusted, selection, channels) { return shared(trusted, selection, channels, { spawnProcess: spawn, workerPath: worker }); }

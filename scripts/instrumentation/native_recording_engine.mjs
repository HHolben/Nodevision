#!/usr/bin/env node
// This endpoint exists only on inherited pipes of the manually launched engineering window.
import { fileURLToPath } from 'node:url';
import { createNativeRecordingEngine } from './NativeRecordingEngine.mjs';
import { attachNativeRecordingPipe } from './NativeRecordingPipe.mjs';
import { createNativeRecordingDiagnostics } from './NativeRecordingDiagnostics.mjs';
const directory = fileURLToPath(new URL('../../ApplicationSystem/build/inst019-private/', import.meta.url));
const diagnostics = createNativeRecordingDiagnostics(directory);
const send = value => { diagnostics.response(value); process.stdout.write(JSON.stringify(value) + '\n'); };
process.on('exit', () => diagnostics.close());
send({ event: 'diagnostics', path: diagnostics.path });
attachNativeRecordingPipe({ input: process.stdin, engine: createNativeRecordingEngine({ send }), send, onCommand: message => diagnostics.command(message) });

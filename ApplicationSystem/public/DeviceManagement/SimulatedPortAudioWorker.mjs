// In-memory substitute for the PortAudio worker process. It never creates a process or opens audio.
export function spawnSimulatedPortAudio(_program, args) {
  const option = name => args[args.indexOf(name) + 1], frames = Number(option('--frames')), rate = Number(option('--rate')), channels = Number(option('--channels'));
  if (!Number.isSafeInteger(frames) || frames < 1 || frames > 4_000_000 || !Number.isSafeInteger(rate) || rate < 8000 || rate > 192000 || ![1, 2].includes(channels)) throw Error('Invalid simulated PortAudio request.');
  const callbacks = new Map(), stdoutListeners = [], stderrListeners = [];
  let frame = 0, closed = false, timer;
  const stdout = { setEncoding() {}, on(type, fn) { if (type === 'data') stdoutListeners.push(fn); } };
  const stderr = { setEncoding() {}, on(type, fn) { if (type === 'data') stderrListeners.push(fn); } };
  const send = data => { for (const fn of stdoutListeners) fn(`${JSON.stringify(data)}\n`); };
  const finish = code => { if (closed) return; closed = true; clearTimeout(timer); timer = setTimeout(() => callbacks.get('close')?.(code, null), 0); };
  function tick() {
    if (closed) return;
    const count = Math.min(512, frames - frame), bytes = new Uint8Array(count * channels * 2), view = new DataView(bytes.buffer);
    for (let i = 0; i < count; i++) for (let channel = 0; channel < channels; channel++) {
      const sample = Math.round(8192 * Math.sin(2 * Math.PI * 100 * (frame + i) / rate + channel * Math.PI / 2));
      view.setInt16((i * channels + channel) * 2, sample, true);
    }
    let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
    frame += count; send({ type: 'pcm', data: btoa(binary) });
    if (frame === frames) { send({ type: 'complete', report: { frames, reported_stream_sample_rate: rate, channels } }); finish(0); }
    else timer = setTimeout(tick, 0);
  }
  timer = setTimeout(() => { if (!closed) { send({ type: 'ready', rate, channels }); timer = setTimeout(tick, 0); } }, 0);
  return { stdout, stderr, once(type, fn) { callbacks.set(type, fn); }, kill() { if (!closed) { send({ type: 'error', message: 'Capture cancelled' }); finish(1); } return true; } };
}

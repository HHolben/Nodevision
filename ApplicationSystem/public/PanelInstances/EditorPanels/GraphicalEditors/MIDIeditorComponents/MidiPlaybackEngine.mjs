// Nodevision/ApplicationSystem/public/PanelInstances/EditorPanels/GraphicalEditors/MIDIeditorComponents/MidiPlaybackEngine.mjs
// This module schedules canonical MIDI events on the Web Audio clock with bounded lookahead and per-track mixer routing. Each editor owns its transport, channel controllers, independent synthesized voices, and cleanup lifecycle.
import { createMidiPlaybackTimeline } from './MidiPlaybackTimeline.mjs';
import { createMidiInstrumentProvider } from './MidiInstrumentProvider.mjs';
import { createMidiPlaybackChase } from './MidiPlaybackChase.mjs';

export function createMidiPlaybackEngine({ document: getDocument, mixer, sequence = () => 0, rate: getRate = () => 1, onStatus = () => {}, onNotes = () => {}, onError = () => {}, instrumentProvider = null, voiceLimit = 128, programOverride = () => null, trackAudible = () => true }) {
  const provider = instrumentProvider || createMidiInstrumentProvider();
  const maxVoices = Math.max(1, Math.min(512, Math.floor(Number(voiceLimit) || 128)));
  let ctx, master, timeline, timer = null, generation = 0, cursor = 0, offset = 0, started = 0, speed = 1, status = 'stopped';
  let preparing = false;
  let channels = [], trackGains = new Map(), channelGains = new Map(), voices = new Set(), queues = new Map(), deferred = new Map();
  let visualCursor = 0, visualEvents = new Map(), highlighted = new Set();
  const unsubscribe = mixer.subscribe(() => updateMixer());
  const position = () => status === 'playing' && !preparing ? offset + Math.max(0, ctx.currentTime - started) * speed : offset;
  const resetChannels = () => { channels = Array.from({ length: 16 }, () => ({ program: 0, volume: 100, expression: 127, sustain: false })); };
  resetChannels();
  function audio() {
    if (ctx) return ctx;
    const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctx) throw new Error('Web Audio is unavailable in this browser');
    ctx = new Ctx(); master = ctx.createGain(); master.gain.value = .5; master.connect(ctx.destination);
    return ctx;
  }
  async function resumeAudio() {
    let timeout;
    try {
      await Promise.race([ctx.resume(), new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('Audio is blocked. Use Play after interacting with the page.')), 1500);
      })]);
    } finally { clearTimeout(timeout); }
  }
  function trackGain(track) {
    if (!trackGains.has(track)) { const node = ctx.createGain(); node.gain.value = mixer.gain(track); node.connect(master); trackGains.set(track, node); }
    return trackGains.get(track);
  }
  function channelGain(track, channel) {
    const key = `${track}:${channel}`;
    if (!channelGains.has(key)) { const node = ctx.createGain(); node.gain.value = channels[channel].volume * channels[channel].expression / (127 * 127); node.connect(trackGain(track)); channelGains.set(key, node); }
    return channelGains.get(key);
  }
  function updateMixer() {
    if (!ctx) return;
    for (const [track, node] of trackGains) node.gain.setTargetAtTime(mixer.gain(track), ctx.currentTime, .01);
  }
  function updateController(channel, when) {
    const value = channels[channel].volume * channels[channel].expression / (127 * 127);
    for (const [key, node] of channelGains) if (Number(key.split(':')[1]) === channel) node.gain.setTargetAtTime(value, when, .01);
  }
  function stopVoices() {
    for (const voice of voices) voice.release(ctx.currentTime, true);
    voices.clear(); queues.clear(); deferred.clear();
  }
  function reserveVoice() {
    if (voices.size >= maxVoices) { const oldest = voices.values().next().value; oldest.release(ctx.currentTime, true); voices.delete(oldest); }
  }
  function startVoice(item, program, when, queueNote = true) {
    const data = item.event.data, channel = data[0] & 15, key = `${item.track}:${channel}:${data[1]}`;
    reserveVoice();
    let voice;
    voice = provider.start(ctx, channelGain(item.track, channel), { pitch: data[1], velocity: data[2], program: programOverride(item.track) ?? program, when, onended: () => voices.delete(voice) });
    voices.add(voice);
    if (queueNote) { if (!queues.has(key)) queues.set(key, []); queues.get(key).push(voice); }
    return voice;
  }
  function apply(item, when, silent = false) {
    const data = item.event.data, type = data[0] & 0xf0, channel = data[0] & 15;
    if (data[0] >= 0xf0) return;
    const state = channels[channel];
    if (type === 0xc0) { state.program = data[1]; return; }
    if (type === 0xb0) {
      if (data[1] === 7) state.volume = data[2];
      if (data[1] === 11) state.expression = data[2];
      if (data[1] === 7 || data[1] === 11) { if (!silent) updateController(channel, when); }
      if (data[1] === 64) {
        const sustain = data[2] >= 64;
        if (state.sustain && !sustain && !silent) { for (const voice of deferred.get(channel) || []) voice.release(when); deferred.delete(channel); }
        state.sustain = sustain;
      }
      return;
    }
    if (silent || channel === 9 || (type !== 0x90 && type !== 0x80) || !trackAudible(item.track)) return;
    const key = `${item.track}:${channel}:${data[1]}`;
    if (type === 0x90 && data[2]) {
      startVoice(item, state.program, when);
    } else {
      const queue = queues.get(key), voice = queue?.shift();
      if (!queue?.length) queues.delete(key);
      if (!voice) return;
      if (state.sustain) { if (!deferred.has(channel)) deferred.set(channel, []); deferred.get(channel).push(voice); }
      else voice.release(when);
    }
  }
  // Reconstruct channel state and held notes when playback begins at an offset.
  function prepare(time) {
    resetChannels(); cursor = 0;
    const chase = createMidiPlaybackChase();
    while (cursor < timeline.events.length && timeline.events[cursor].seconds < time) {
      const item = timeline.events[cursor++], channel = item.event.data[0] & 15;
      if ((item.event.data[0] & 0xe0) !== 0x80 || trackAudible(item.track)) chase.observe(item, channels[channel]);
      apply(item, 0, true);
    }
    for (const { item, program } of chase.held()) startVoice(item, program, ctx.currentTime);
    for (const [channel, notes] of chase.sustained()) {
      deferred.set(channel, notes.map(({ item, program }) => startVoice(item, program, ctx.currentTime, false)));
    }
    visualEvents = new Map(); highlighted.clear(); visualCursor = 0;
    for (const note of getDocument().notes) if (!note.on.deleted && !note.off.deleted) {
      visualEvents.set(note.on.id, [note.id, true]); visualEvents.set(note.off.id, [note.id, false]);
    }
  }
  function updateHighlights(time) {
    let changed = false;
    while (visualCursor < timeline.events.length && timeline.events[visualCursor].seconds <= time) {
      const item = visualEvents.get(timeline.events[visualCursor++].event.id);
      if (item) { if (item[1]) highlighted.add(item[0]); else highlighted.delete(item[0]); changed = true; }
    }
    if (changed) onNotes(new Set(highlighted));
  }
  // Schedule a bounded look-ahead and invalidate pending work on stop or disposal.
  function pump(token) {
    if (token !== generation || status !== 'playing') return;
    const now = ctx.currentTime, horizon = position() + .12 * speed;
    updateHighlights(position());
    while (cursor < timeline.events.length && timeline.events[cursor].seconds <= horizon) {
      const item = timeline.events[cursor++]; apply(item, Math.max(now, started + (item.seconds - offset) / speed));
    }
    if (position() >= timeline.duration && cursor >= timeline.events.length) { stop(true); onStatus(status); return; }
    timer = setTimeout(() => pump(token), 25);
  }
  function stop(reset = true) {
    generation++; if (timer !== null) clearTimeout(timer); timer = null;
    preparing = false;
    if (ctx) {
      stopVoices();
      for (const node of channelGains.values()) node.gain.cancelScheduledValues(ctx.currentTime);
    }
    highlighted.clear(); onNotes(new Set());
    if (reset) offset = 0; status = 'stopped';
  }
  async function play() {
    if (status === 'playing') return;
    const token = ++generation;
    try {
      audio(); started = ctx.currentTime; preparing = true; status = 'playing'; onStatus(status);
      if (ctx.state === 'suspended') await resumeAudio();
      if (token !== generation) return;
      if (ctx.state !== 'running') throw new Error('Audio is blocked. Activate playback again to enable sound.');
      timeline = createMidiPlaybackTimeline(getDocument(), sequence());
      if (offset >= timeline.duration) offset = 0;
      let preparationTimeout;
      try { await Promise.race([provider.prepare(ctx, timeline), new Promise(resolve => { preparationTimeout = setTimeout(resolve, 2000); })]); }
      finally { clearTimeout(preparationTimeout); }
      if (token !== generation) return;
      prepare(offset);
      for (let channel = 0; channel < 16; channel++) updateController(channel, ctx.currentTime);
      speed = Math.max(.01, Number(getRate()) || 1);
      started = ctx.currentTime; preparing = false; status = 'playing'; onStatus(status); pump(token);
    } catch (error) { if (token === generation) { preparing = false; status = 'stopped'; onStatus(status); onError(error); } }
  }
  return {
    play,
    pause() { if (status !== 'playing') return; offset = position(); stop(false); status = 'paused'; onStatus(status); },
    stop() { stop(true); onStatus(status); },
    seek(tick) { const wasPlaying = status === 'playing'; stop(false); timeline = createMidiPlaybackTimeline(getDocument(), sequence()); offset = Math.min(timeline.duration, timeline.secondsAt(Math.max(0, tick))); status = 'paused'; if (wasPlaying) play(); else onStatus(status); },
    preview(pitch, track, channel = 0, velocity = 100) {
      try { audio(); if (ctx.state === 'suspended') ctx.resume().catch(onError); if (channel === 9) throw new Error('Percussion preview is not supported');
        const temp = createMidiPlaybackTimeline(getDocument(), sequence()), playingChannels = channels; resetChannels();
        for (const item of temp.events) { if (item.seconds > position()) break; apply(item, 0, true); }
        const program = channels[channel].program; channels = playingChannels;
        reserveVoice();
        let voice; voice = provider.start(ctx, channelGain(track, channel), { pitch, velocity, program, when: ctx.currentTime, onended: () => voices.delete(voice) }); voices.add(voice); return () => voice.release(ctx.currentTime);
      } catch (error) { onError(error); return () => {}; }
    },
    status() { return { status, tick: timeline ? timeline.tickAt(position()) : 0, seconds: position(), activeVoices: voices.size }; },
    dispose() { stop(true); unsubscribe(); for (const node of channelGains.values()) node.disconnect(); for (const node of trackGains.values()) node.disconnect(); master?.disconnect(); if (ctx && ctx.state !== 'closed') ctx.close(); },
  };
}

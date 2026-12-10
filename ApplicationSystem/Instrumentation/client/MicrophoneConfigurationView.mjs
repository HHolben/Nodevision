// Nodevision/ApplicationSystem/Instrumentation/client/MicrophoneConfigurationView.mjs
// Display browser-reported microphone settings and capability hints without exposing endpoint identifiers.
export function showMicrophoneConfiguration(element, report) {
  const settings = report?.mediaSettings, caps = report?.mediaCapabilities;
  if (!settings) { element.textContent = 'Actual microphone settings are available only after an approved browser request.'; return; }
  const range = value => value ? `${value.min}–${value.max}` : 'unreported';
  const processing = name => settings[name] === undefined ? 'unreported' : String(settings[name]);
  const graph = report.graph?.mode === 'silent-warmup' ? `no-output sink confirmed, at least ${report.graph.warmupMs} ms warmup; ` : '';
  element.textContent = `Browser track: ${settings.channelCount ?? 'unreported'} channel(s), ${settings.sampleRate ?? 'unreported'} Hz; ` +
    `AudioContext: ${report.contextSampleRate ?? 'not started'} Hz; ${graph}worklet input: ${report.workletChannels ?? 'not received'} channel(s). Browser capability hints: channels ${range(caps?.channelCount)}, rate ${range(caps?.sampleRate)} Hz. ` +
    `Reported processing: echo ${processing('echoCancellation')}, noise ${processing('noiseSuppression')}, gain ${processing('autoGainControl')}. ` +
    'Capabilities are hints, not guarantees; choose a compatible configuration and approve a new request.';
}

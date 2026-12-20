// Translate a user-facing output choice into the authorized capture mapping.
// Actual input counts remain strictly checked by the acquisition adapter.
export function microphoneChannelMode(choice, selected) {
  const count = selected?.channels;
  if (choice === 'mono' && (count === 1 || count === 2)) return { outputChannels: 1, mix: count === 2 };
  if (choice === 'mix' && count === 2) return { outputChannels: 1, mix: true };
  if (choice === String(count) && (count === 1 || count === 2)) return { outputChannels: count, mix: false };
  return null;
}

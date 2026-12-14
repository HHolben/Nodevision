// Nodevision/scripts/inst021-p2/mutate-result.mjs
// Construct one explicit negative-test mutation of a released HTTP result chunk.
export function mutateReleasedChunk(bytes, scenario) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 1024 * 1024 || !['corrupted-result', 'partial-result'].includes(scenario)) throw TypeError('Invalid result fault injection.');
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (!Number.isSafeInteger(data?.offset) || data.offset < 0 || !Array.isArray(data.channels) || data.channels.length !== 2 ||
      !data.channels.every(channel => Array.isArray(channel) && channel.length >= 2 && channel.length <= 8192 && channel.length === data.channels[0].length && channel.every(value => Number.isFinite(value) && Math.abs(value) <= 1))) throw Error('Released result chunk is unsuitable for the negative case.');
  if (scenario === 'corrupted-result') data.channels[0][0] = data.channels[0][0] === 0 ? .125 : 0;
  else data.channels[0].pop();
  return Buffer.from(JSON.stringify(data));
}

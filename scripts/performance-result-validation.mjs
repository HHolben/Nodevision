// Nodevision/scripts/performance-result-validation.mjs
// Validate benchmark process output independently of noisy timing values and reject missing or malformed measurements.

export function validatePerformanceResult(result) {
  if (result.code !== 0 || result.signal || result.timedOut || result.overflow) return 'Benchmark process failed or did not complete.';
  const output = result.stdout?.trim();
  if (!output) return 'Benchmark produced no raw output.';
  try {
    JSON.parse(output);
    return null;
  } catch {
    try {
      for (const line of output.split('\n')) JSON.parse(line);
      return null;
    } catch {
      return 'Benchmark output is not valid JSON or JSON Lines.';
    }
  }
}

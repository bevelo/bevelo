// Summary statistics over the per-run values of one metric.

export function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const rank = (q) => sorted[Math.min(n - 1, Math.max(0, Math.ceil(q * n) - 1))];
  const median = n % 2 === 1 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
  return { n, median, p95: rank(0.95), min: sorted[0], max: sorted[n - 1] };
}

/** Frames a 60 Hz display would have shown that the page did not: an interval of k frames drops k - 1. */
export function droppedFrames(intervals) {
  return intervals.reduce((sum, dt) => sum + Math.max(0, Math.round(dt / (1000 / 60)) - 1), 0);
}

export const round = (value, digits = 2) => Number(value.toFixed(digits));

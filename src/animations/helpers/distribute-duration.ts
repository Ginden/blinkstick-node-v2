/**
 * Splits `totalMs` into `count` whole-millisecond durations that sum exactly to `totalMs`
 * (assuming `totalMs` is an integer). Durations differ by at most 1 ms.
 * @internal
 */
export function distributeDuration(totalMs: number, count: number): number[] {
  const total = Math.floor(totalMs);
  const durations: number[] = [];
  for (let i = 0; i < count; i++) {
    durations.push(Math.floor(((i + 1) * total) / count) - Math.floor((i * total) / count));
  }
  return durations;
}

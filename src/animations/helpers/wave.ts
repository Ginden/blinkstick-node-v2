import type { SimpleFrame } from '../frame/simple-frame';
import { ComplexFrame } from '../frame/complex-frame';
import type { RgbTuple } from '../../types';
import { assert } from 'tsafe';

/** Output frames shorter than this are coalesced to keep the rate at or below 100 FPS. */
const MIN_FRAME_MS = 10;

/**
 * @category Animation
 */
export type WaveOptions = {
  fillWith?: RgbTuple;
  lagMs: number;
  ledCount: number;
};

/**
 * @summary Build wave effect
 *
 * @remarks Build wave effect by time-line stitching – this guarantees the overall
 * duration is exactly:
 *    animationDuration + lagMs × (ledCount - 1)
 * and avoids the subtle frame-cutting rules of
 * `convertSimpleFramesToComplexFrame`.
 *
 * Colour changes closer together than 10 ms are coalesced into one output frame showing the
 * state at its start (the wave keeps advancing between frames); the last frame always shows
 * the final state of every LED.
 * @experimental
 * @category Animation
 */
export function wave(
  animation: Iterable<SimpleFrame>,
  { fillWith = [0, 0, 0] as const, ledCount, lagMs }: WaveOptions,
): Iterable<ComplexFrame> {
  assert(ledCount > 0, 'ledCount must be greater than 0');
  assert(lagMs >= 0, 'lagMs must be greater than or equal to 0');

  const srcFrames: SimpleFrame[] = Array.isArray(animation)
    ? (animation as SimpleFrame[]).slice()
    : Array.from(animation);

  if (srcFrames.length === 0) {
    return [];
  }

  // Pre-compute cumulative end-times of the source animation (relative to its
  // own start, i.e. LED-0).
  const cumulativeEnds: number[] = [0];
  for (const f of srcFrames) cumulativeEnds.push(cumulativeEnds.at(-1)! + f.duration);

  // Collect every timestamp at which *any* LED may change colour.
  const changeTs: number[] = [];
  for (let led = 0; led < ledCount; led += 1) {
    const offset = led * lagMs;
    for (const t of cumulativeEnds) changeTs.push(offset + t);
  }
  changeTs.sort((a, b) => a - b);
  // de-dupe
  const uniq: number[] = [];
  for (const t of changeTs) if (uniq[uniq.length - 1] !== t) uniq.push(t);

  // Helper: colour of given LED at (inclusive) time `t`.
  function colourAt(led: number, t: number): RgbTuple {
    const start = led * lagMs;
    if (t < start) return [...fillWith] as RgbTuple;
    let rel = t - start;
    for (const f of srcFrames) {
      if (rel < f.duration) return f.rgb;
      rel -= f.duration;
    }
    return srcFrames[srcFrames.length - 1].rgb;
  }

  const end = uniq[uniq.length - 1];
  // Every LED shows its final colour from this timestamp on.
  const finalStateTs = uniq.length >= 2 ? uniq[uniq.length - 2] : 0;

  return {
    *[Symbol.iterator](): Generator<ComplexFrame> {
      const last = uniq.length - 1;
      let i = 0;
      while (i < last) {
        const start = uniq[i];
        // Coalesce changes closer than MIN_FRAME_MS into one output interval.
        let j = i + 1;
        while (j < last && uniq[j] - start < MIN_FRAME_MS) j += 1;
        // A tail shorter than MIN_FRAME_MS is absorbed into this interval.
        if (j < last && end - uniq[j] < MIN_FRAME_MS) j = last;
        // The final interval shows the final state, so the wave never ends mid-way.
        const sampleAt = j === last && i > 0 ? finalStateTs : start;
        const colours: RgbTuple[] = Array.from({ length: ledCount }, (_, led) =>
          colourAt(led, sampleAt),
        );
        yield new ComplexFrame(colours, uniq[j] - start);
        i = j;
      }
    },
  };
}

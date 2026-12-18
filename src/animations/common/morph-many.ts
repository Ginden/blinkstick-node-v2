import type { RgbTuple } from '../../types';
import { SimpleFrame } from '../frame/simple-frame';
import { clampRgb } from '../../utils';
import { assertFpsBelow100 } from '../helpers/assert-fps-below-100';
import { distributeDuration } from '../helpers/distribute-duration';
import { assert } from 'tsafe';

/**
 * @summary Smooth transition between multiple RGB colors.
 * @remarks Unlike `morph`, the output includes the endpoints: each segment between two consecutive
 * colors is sampled from its start color to its end color inclusive, so it needs at least 2 frames.
 * `steps` (total number of frames, fractional values rounded down) must therefore be at least
 * `2 * (tuples.length - 1)`; otherwise an error is thrown before any frame is generated.
 * Steps that don't divide evenly go one extra to each of the earliest segments.
 * Frame durations are whole milliseconds summing exactly to `overMs`.
 * Default `steps` targets ~30 FPS, but never less than the minimum above.
 * @category Animation
 */
export function morphMany(
  tuples: RgbTuple[],
  overMs: number,
  stepsRaw?: number,
): Iterable<SimpleFrame> {
  assert(tuples.length > 1, 'At least two tuples are required for morphing.');
  const segments = tuples.length - 1;
  const minSteps = 2 * segments;
  const steps =
    stepsRaw === undefined ? Math.max(minSteps, Math.floor(overMs / 33)) : Math.floor(stepsRaw);
  assert(
    steps >= minSteps,
    `morphMany needs at least 2 steps per segment: ${tuples.length} colors require at least ${minSteps} steps, got ${stepsRaw}`,
  );
  assertFpsBelow100(overMs, steps);
  const baseSteps = Math.floor(steps / segments);
  const remainder = steps - baseSteps * segments;
  const durations = distributeDuration(overMs, steps);

  return {
    *[Symbol.iterator]() {
      let frameIndex = 0;
      for (let i = 0; i < segments; i++) {
        const from = tuples[i];
        const to = tuples[i + 1];
        const segmentSteps = baseSteps + (i < remainder ? 1 : 0);
        for (let j = 0; j < segmentSteps; j++) {
          const ratio = j / (segmentSteps - 1);
          const rgb = from.map((c, k) => clampRgb(Math.round(c + (to[k] - c) * ratio))) as RgbTuple;
          yield new SimpleFrame(rgb, durations[frameIndex++]);
        }
      }
    },
  };
}

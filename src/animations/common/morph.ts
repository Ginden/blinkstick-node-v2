import { assert } from 'tsafe';
import type { RgbTuple } from '../../types/rgb-tuple';
import { clampRgb } from '../../utils/clamp';
import { SimpleFrame } from '../frame/simple-frame';
import { assertFpsBelow100 } from '../helpers/assert-fps-below-100';
import { distributeDuration } from '../helpers/distribute-duration';

/**
 * @summary Generates intermediate frames between two RGB colors. These don't include the start and end frames.
 * @remarks Fractional `steps` are rounded down (minimum 1). Frame durations are whole milliseconds
 * summing exactly to `overMs`.
 * @category Animation
 */
export function morph(
  from: RgbTuple,
  to: RgbTuple,
  overMs: number,
  stepsRaw = overMs / 16,
): Iterable<SimpleFrame> {
  assert(stepsRaw > 0, 'steps must be greater than 0');
  const steps = Math.max(1, Math.floor(stepsRaw));
  assertFpsBelow100(overMs, steps);
  const durations = distributeDuration(overMs, steps);
  return {
    *[Symbol.iterator]() {
      for (let i = 0; i < steps; i++) {
        const ratio = (i + 1) / (steps + 1);
        const r = clampRgb(from[0] + (to[0] - from[0]) * ratio);
        const g = clampRgb(from[1] + (to[1] - from[1]) * ratio);
        const b = clampRgb(from[2] + (to[2] - from[2]) * ratio);
        yield new SimpleFrame([r, g, b], durations[i]);
      }
    },
  };
}

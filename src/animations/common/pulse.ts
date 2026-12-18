import { SimpleFrame } from '../frame/simple-frame';
import type { RgbTuple } from '../../types/rgb-tuple';
import { clampRgb } from '../../utils/clamp';
import { assert } from 'tsafe';
import { assertFpsBelow100 } from '../helpers/assert-fps-below-100';
import { distributeDuration } from '../helpers/distribute-duration';

/**
 * @category Animation
 * @category Inputs
 */
export type PulseOptions = {
  /**
   * Number of brightness increments in each half of the pulse.
   * The pulse emits `2 * steps + 1` frames: black, `steps - 1` rising levels, the full color,
   * `steps - 1` falling levels and black again. Fractional values are rounded down (minimum 1).
   * Defaults to a value giving roughly 30 frames per second.
   */
  steps?: number;
  overMs: number;
};

/**
 * Default number of steps per half giving roughly 30 FPS for the whole pulse.
 */
function defaultPulseSteps(overMs: number): number {
  return Math.max(1, Math.floor((overMs / 33 - 1) / 2));
}

/**
 * @summary Pulses a color: fades from black up to the color and back down to black.
 * @remarks Frame durations are whole milliseconds that sum exactly to `overMs`.
 * @category Animation
 */
export function pulse(
  rgb: RgbTuple,
  { overMs, steps: rawSteps }: PulseOptions,
): Iterable<SimpleFrame> {
  assert(overMs > 0, 'overMs must be greater than 0');
  assert(rawSteps === undefined || rawSteps > 0, 'steps must be greater than 0');
  const steps =
    rawSteps === undefined ? defaultPulseSteps(overMs) : Math.max(1, Math.floor(rawSteps));
  const frameCount = 2 * steps + 1;
  assertFpsBelow100(overMs, frameCount);
  const durations = distributeDuration(overMs, frameCount);
  return {
    *[Symbol.iterator]() {
      for (let i = 0; i < frameCount; i++) {
        const brightness = (steps - Math.abs(steps - i)) / steps;
        yield new SimpleFrame(
          rgb.map((channel) => clampRgb(Math.round(channel * brightness))) as RgbTuple,
          durations[i],
        );
      }
    },
  };
}

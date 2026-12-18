import type { ColorInput } from '../types';
import { pulse } from './common/pulse';
import { repeat } from './helpers/repeat';
import { colorInputToRgbTuple } from '../utils/colors/color-input-to-rgb-tuple';
import { morph } from './common/morph';
import { morphMany } from './common/morph-many';
import type { Frame } from './frame/frame';

/**
 * @summary Bag of static methods for creating animations.
 * @remarks This class is a collection of static methods to create common animations.
 * You should use these methods to create animations easily.
 * @category Animation
 */
export abstract class Animation {
  /**
   * This class is not meant to be instantiated.
   * @private
   */
  private constructor() {}
  /**
   * @summary Shorthand for `repeat`
   * @param animation
   * @param repeatCount
   */
  static repeat(animation: FrameIterable, repeatCount: number) {
    return repeat(animation, repeatCount);
  }

  /**
   * @summary Shorthand for `repeat(pulse(color, { overMs, steps }), repeatCount)`
   * @param steps Brightness increments per half of the pulse, see `PulseOptions.steps`.
   * Defaults to roughly 30 FPS.
   */
  static pulse(color: ColorInput, overMs: number, steps?: number, repeatCount: number = 1) {
    const actualColorTuple = colorInputToRgbTuple(color);
    const pulseIterator = pulse(actualColorTuple, { steps, overMs });
    if (repeatCount === 1) {
      return pulseIterator;
    }
    return repeat(pulseIterator, repeatCount);
  }

  /**
   * @summary Shorthand for `morph(from, to, overMs, steps)`
   * @remarks Yields only intermediate frames. Fractional steps are rounded down (minimum 1).
   */
  static morph(
    from: ColorInput,
    to: ColorInput,
    overMs: number,
    steps: number = overMs / 17,
  ): FrameIterable {
    const baseRgb = colorInputToRgbTuple(from);
    const targetRgb = colorInputToRgbTuple(to);
    return morph(baseRgb, targetRgb, overMs, steps);
  }

  /**
   * @summary Shorthand for `morphMany(tuples, overMs, steps)`
   * @remarks Includes both endpoints of every segment, so `steps` must be at least
   * `2 * (tuples.length - 1)`. Defaults to ~17 ms per frame, but never fewer than that minimum.
   */
  static morphMany(tuples: ColorInput[], overMs: number, steps?: number) {
    const resolvedSteps = steps ?? Math.max(2 * (tuples.length - 1), Math.floor(overMs / 17));
    return morphMany(tuples.map(colorInputToRgbTuple), overMs, resolvedSteps);
  }
}

/**
 * @category Animation
 */
export type FrameIterable = Iterable<Frame> | AsyncIterable<Frame>;

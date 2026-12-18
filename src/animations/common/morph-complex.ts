import assert from 'assert';
import type { FrameIterable } from '../animation-description';
import type { Frame } from '../frame/frame';
import { ComplexFrame } from '../frame/complex-frame';
import { SimpleFrame } from '../frame/simple-frame';
import { WaitFrame } from '../frame/wait-frame';
import { morph } from './morph';
import { clampRgb } from '../../utils';
import type { RgbTuple } from '../../types';
import { assertFpsBelow100 } from '../helpers/assert-fps-below-100';
import { distributeDuration } from '../helpers/distribute-duration';

function assertSameLedCount(a: ComplexFrame, b: ComplexFrame) {
  assert(
    a.colors.length === b.colors.length,
    `Cannot morph between frames with different LED counts (${a.colors.length} and ${b.colors.length})`,
  );
}

/**
 * @summary Generates intermediate frames morphing from one complex frame to another.
 * @remarks Like `morph`, the start and end frames themselves are not included.
 * @category Animation
 */
export function morphBetweenComplexFrames(
  fromFrame: ComplexFrame,
  toFrame: ComplexFrame,
  overMs: number,
  stepsRaw?: number,
): Iterable<ComplexFrame> {
  const steps = (stepsRaw ?? overMs / 60) | 0;
  assert(steps > 0, 'Steps must be greater than 0');
  assertFpsBelow100(overMs, steps);
  assertSameLedCount(fromFrame, toFrame);
  const durations = distributeDuration(overMs, steps);
  return {
    *[Symbol.iterator]() {
      const firstFrame = fromFrame.colors;
      const lastFrame = toFrame.colors;

      for (let i = 0; i < steps; i++) {
        const progress = (i + 1) / (steps + 1);

        const colors = firstFrame.map((color, ledIndex) => {
          return color.map((component, componentIndex) => {
            const start = component;
            const end = lastFrame[ledIndex][componentIndex];
            const interpolated = start + progress * (end - start);
            return clampRgb(interpolated);
          }) as RgbTuple;
        });

        yield new ComplexFrame(colors, durations[i]);
      }
    },
  };
}

/**
 * @summary Smooth transition between two animations.
 * @category Animation
 */
export function morphComplex(
  source: FrameIterable,
  target: FrameIterable,
  overMs: number,
  stepsRaw?: number,
): AsyncIterable<Frame> {
  // Default to ~30 fps to avoid sending excessive number of HID reports on
  // real BlinkStick hardware (USB latency makes >30 fps impractical).
  const steps = stepsRaw === undefined ? Math.max(1, Math.floor(overMs / 33)) : stepsRaw | 0; // ≈ 30 frames-per-second
  assert(steps > 0, 'Steps must be greater than 0');
  assertFpsBelow100(overMs, steps);
  return {
    [Symbol.asyncIterator]: async function* () {
      let lastSourceFrame: SimpleFrame | ComplexFrame | undefined = undefined;
      for await (const frame of source) {
        yield frame;
        if (frame instanceof WaitFrame) {
          continue;
        }
        lastSourceFrame = frame;
      }
      assert(lastSourceFrame, 'Source animation is empty');

      // We do this, because generator[Symbol.asyncIterator]() === generator - there is no "forking"
      // Therefore, we can take the first frame from the target animation and then yield all other frames
      const targetAsGenerator = (async function* () {
        yield* target;
      })();

      const { value: firstTargetFrame } = await targetAsGenerator.next();
      assert(firstTargetFrame, 'Target animation is empty');
      // MORPH LOGIC HERE
      if (firstTargetFrame instanceof WaitFrame) {
        throw new Error('Cannot morph to a NullFrame');
      }
      // Give me pattern matching plz
      if (firstTargetFrame instanceof SimpleFrame && lastSourceFrame instanceof SimpleFrame) {
        yield* morph(lastSourceFrame.rgb, firstTargetFrame.rgb, overMs, steps);
      } else {
        const ledCount = (
          lastSourceFrame instanceof ComplexFrame
            ? lastSourceFrame
            : (firstTargetFrame as ComplexFrame)
        ).colors.length;
        const fromFrame =
          lastSourceFrame instanceof ComplexFrame
            ? lastSourceFrame
            : ComplexFrame.fromSimpleFrame(lastSourceFrame, ledCount);
        const toFrame =
          firstTargetFrame instanceof ComplexFrame
            ? firstTargetFrame
            : ComplexFrame.fromSimpleFrame(firstTargetFrame, ledCount);

        yield* morphBetweenComplexFrames(fromFrame, toFrame, overMs, steps);
      }

      yield firstTargetFrame;
      for await (const frame of targetAsGenerator) {
        yield frame;
      }
    },
  };
}

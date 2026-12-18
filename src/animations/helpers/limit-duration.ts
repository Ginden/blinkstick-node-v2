import { assert } from 'tsafe';
import { FrameIterable } from '../animation-description';
import { ComplexFrame } from '../frame/complex-frame';
import { SimpleFrame } from '../frame/simple-frame';
import { Frame } from '../frame/frame';
import { WaitFrame } from '../frame/wait-frame';

function shortenFrame(frame: Frame, duration: number): Frame {
  if (frame instanceof SimpleFrame) {
    return new SimpleFrame(frame.rgb, duration);
  }
  if (frame instanceof ComplexFrame) {
    return new ComplexFrame(frame.colors, duration);
  }
  return new WaitFrame(duration);
}

/**
 * @summary Sets maximum duration for an animation.
 * The last frame can be shortened to fit the maximum duration.
 * Frames beyond the maximum duration are dropped, and the source is not read past the frame that reaches the limit.
 * @category Animation
 */
export function limitDuration(
  animation: FrameIterable,
  maximumDuration: number,
): AsyncIterable<Frame> {
  assert(maximumDuration > 0, 'maximumDuration must be greater than 0');
  return {
    [Symbol.asyncIterator]: async function* (): AsyncGenerator<Frame> {
      let timeTook = 0;
      for await (const frame of animation) {
        const remaining = maximumDuration - timeTook;
        if (frame.duration >= remaining) {
          // This frame exhausts the budget: emit it (shortened if needed) and stop without
          // pulling another frame. Returning from `for await` lets the source clean up.
          yield frame.duration === remaining ? frame : shortenFrame(frame, remaining);
          return;
        }
        yield frame;
        timeTook += frame.duration;
      }
    },
  };
}

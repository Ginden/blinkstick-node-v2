import { assert } from 'tsafe';
import { FrameIterable } from '../animation-description';
import { Frame } from '../frame/frame';

/**
 * @summary Combines multiple synchronous animations into a single iterable.
 * @category Animation
 */
export function combineSync<T extends Frame>(...animations: Iterable<T>[]): Iterable<T> {
  assert(animations.length > 0, 'At least one animation is required');
  return {
    [Symbol.iterator]: function* () {
      for (const animation of animations) {
        yield* animation;
      }
    },
  };
}

/**
 * @summary Combines multiple asynchronous animations into a single async iterable.
 * @category Animation
 */
export function combine(...animations: FrameIterable[]): AsyncIterable<Frame> {
  assert(animations.length > 0, 'At least one animation is required');
  // Validate eagerly, so invalid input fails at setup instead of in the middle of playback
  for (const animation of animations) {
    assert(
      animation != null &&
        (typeof (animation as AsyncIterable<Frame>)[Symbol.asyncIterator] === 'function' ||
          typeof (animation as Iterable<Frame>)[Symbol.iterator] === 'function'),
      'Each animation must be an iterable or async iterable of frames',
    );
  }
  return {
    [Symbol.asyncIterator]: async function* () {
      for await (const animation of animations) {
        yield* animation;
      }
    },
  };
}

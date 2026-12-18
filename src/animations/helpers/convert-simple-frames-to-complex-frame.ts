import { SimpleFrame } from '../frame/simple-frame';
import { ComplexFrame } from '../frame/complex-frame';
import type { RgbTuple } from '../../types';
import { assert } from 'tsafe';

interface LedState {
  frames: SimpleFrame[];
  index: number; // index of *current* visible (positive-duration) frame in `frames`
  remaining: number; // remaining time of the current frame
  startedAtBoundary: boolean; // whether the current frame began at the previous boundary
  exhausted: boolean; // no visible frames left - the LED shows `fillMissingEndWith`
}

/**
 * Index of the first frame at or after `from` with a positive duration, or `null` if none.
 * Zero-duration frames are instantaneous changes and are never displayed.
 */
function findVisibleFrame(frames: readonly SimpleFrame[], from: number): number | null {
  for (let i = from; i < frames.length; i++) {
    if (frames[i].duration > 0) {
      return i;
    }
  }
  return null;
}

/**
 * Moves the LED to the first visible frame at or after `from`, or marks it as exhausted.
 * When `maxDuration` is given, the new frame's first slice is capped to it.
 */
function enterFrame(st: LedState, from: number, maxDuration?: number): void {
  const index = findVisibleFrame(st.frames, from);
  if (index === null) {
    st.exhausted = true;
    st.remaining = 0;
    st.startedAtBoundary = false;
    return;
  }
  const { duration } = st.frames[index];
  st.index = index;
  st.remaining = maxDuration === undefined ? duration : Math.min(duration, maxDuration);
  st.startedAtBoundary = true;
}

/**
 * @summary Converts multiple simple frame iterables (one per LED) into a single complex frame iterable.
 * @remarks
 * This function allows you to convert a set of simple frames into complex frames -
 * effectively animating each LED independently.
 *
 * 1. A complex frame is emitted whenever *any* LED changes its colour.
 *
 * 2. If a LED changes its colour, **all other LEDs** that still have at least
 *    one more simple frame will also transition to their next frame – even if
 *    their current one has not finished yet. This keeps colour-changes across
 *    LEDs perfectly aligned (see the third test case).
 *
 * 3. When a LED runs out of simple frames (or has none at all) it shows `fillMissingEndWith`, defaulting to black,
 *    until every LED has finished.
 *
 * 4. Zero-duration frames are instantaneous and never displayed; the LED continues with its next frame.
 * @experimental
 * @category Animation
 */
export function convertSimpleFramesToComplexFrame(
  simpleFrames: Exclude<Iterable<SimpleFrame>, Generator>[],
  fillMissingEndWith: RgbTuple = [0, 0, 0],
  ledCount: number = simpleFrames.length,
): Iterable<ComplexFrame> {
  assert(ledCount > 0, 'ledCount must be greater than 0');
  assert(simpleFrames.length === ledCount, 'simpleFrames length must be equal to ledCount');

  const perLedFrames: SimpleFrame[][] = simpleFrames.map((iter) =>
    Array.isArray(iter) ? iter.slice() : Array.from(iter),
  );

  return {
    *[Symbol.iterator](): Generator<ComplexFrame> {
      const states: LedState[] = perLedFrames.map((frames): LedState => {
        const st: LedState = {
          frames,
          index: 0,
          remaining: 0,
          startedAtBoundary: true,
          exhausted: false,
        };
        enterFrame(st, 0);
        return st;
      });

      while (true) {
        // Determine the minimum remaining time amongst *active* LEDs.
        let minStep = Number.POSITIVE_INFINITY;
        for (const s of states) {
          if (!s.exhausted && s.remaining < minStep) {
            minStep = s.remaining;
          }
        }

        // If every LED finished -> stop iteration.
        if (!Number.isFinite(minStep)) {
          break;
        }

        const colours: RgbTuple[] = states.map((st) =>
          st.exhausted ? fillMissingEndWith : st.frames[st.index].rgb,
        );
        yield ComplexFrame.createValid(colours, minStep);

        // Flag to indicate that at least one LED ends *naturally* with this slice.
        const someLedEnded = states.some((st) => !st.exhausted && st.remaining === minStep);

        // Update LED states.
        for (const st of states) {
          if (st.exhausted) {
            continue;
          }

          if (st.remaining === minStep) {
            // Natural end - play the next visible frame in full.
            enterFrame(st, st.index + 1);
          } else if (
            st.startedAtBoundary &&
            someLedEnded &&
            findVisibleFrame(st.frames, st.index + 1) !== null
          ) {
            // Forced cut - the first slice of the next frame lasts at most `minStep`
            // to keep all LEDs in sync.
            enterFrame(st, st.index + 1, minStep);
          } else {
            // Continue current frame.
            st.remaining -= minStep;
            st.startedAtBoundary = false;
          }
        }
      }
    },
  };
}

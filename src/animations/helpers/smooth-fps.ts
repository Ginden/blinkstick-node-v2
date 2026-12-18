import { assert } from 'tsafe';

import type { FrameIterable } from '../animation-description';
import type { Frame } from '../frame/frame';
import { SimpleFrame } from '../frame/simple-frame';
import { ComplexFrame } from '../frame/complex-frame';
import { WaitFrame } from '../frame/wait-frame';
import type { RgbTuple } from '../../types';

/** Colours shown by the device at a given point of playback. */
type VisibleColours =
  | { kind: 'simple'; rgb: RgbTuple }
  | { kind: 'complex'; colors: readonly RgbTuple[] };

/** A stretch of the current output slice during which `colours` were visible. */
type Segment = { colours: VisibleColours; duration: number };

function visibleColoursOf(frame: SimpleFrame | ComplexFrame): VisibleColours {
  return frame instanceof SimpleFrame
    ? { kind: 'simple', rgb: frame.rgb }
    : { kind: 'complex', colors: frame.colors.slice() };
}

/**
 * Duration-weighted average of the segments of one output slice.
 * Produces a {@link SimpleFrame} when every segment is uniform, a {@link ComplexFrame} otherwise.
 */
function buildAveragedFrame(segments: readonly Segment[], sliceDuration: number): Frame {
  let ledCount = 0;
  for (const { colours } of segments) {
    if (colours.kind === 'complex') {
      ledCount = Math.max(ledCount, colours.colors.length);
    }
  }
  const allSimple = ledCount === 0;
  if (allSimple) ledCount = 1;

  const sums: number[][] = Array.from({ length: ledCount }, () => [0, 0, 0]);
  for (const { colours, duration } of segments) {
    for (let led = 0; led < ledCount; led += 1) {
      const col: RgbTuple =
        colours.kind === 'simple'
          ? colours.rgb
          : (colours.colors[led] ?? colours.colors[colours.colors.length - 1] ?? [0, 0, 0]);
      sums[led][0] += col[0] * duration;
      sums[led][1] += col[1] * duration;
      sums[led][2] += col[2] * duration;
    }
  }

  const averaged = sums.map((sum) => [
    Math.round(sum[0] / sliceDuration),
    Math.round(sum[1] / sliceDuration),
    Math.round(sum[2] / sliceDuration),
  ]) as RgbTuple[];

  return allSimple
    ? new SimpleFrame(averaged[0], sliceDuration)
    : new ComplexFrame(averaged, sliceDuration);
}

/**
 * @summary **Streaming** FPS smoother.
 *
 * @remarks Guarantees that no more than `maxFps` frames per second are produced **while
 * preserving the original animation duration**. Colours inside every output
 * slice are calculated as the duration-weighted average of the covered source
 * frames, in playback order: a {@link WaitFrame} contributes the colours of the source frame
 * preceding it. Output durations are integers taken from cumulative slice boundaries, so they
 * add up to the source duration. Leading wait frames (before any colour is known) are emitted as a
 * single {@link WaitFrame}, keeping the device's existing state. Zero-duration source frames are
 * instantaneous. Works with both `Iterable` and `AsyncIterable` sources.
 *
 * @experimental
 * @category Animation
 */
export function smoothFps(animation: FrameIterable, maxFps = 60): AsyncIterable<Frame> {
  assert(maxFps > 0, 'maxFps must be greater than 0');
  const SLICE = 1000 / maxFps;

  return {
    [Symbol.asyncIterator]: async function* (): AsyncGenerator<Frame> {
      let visible: VisibleColours | null = null;
      let leadingWait = 0;

      // Slicing starts once the first colour is known; times below are relative to that point.
      let sliceIndex = 0;
      let sliceStart = 0;
      let cursor = 0;
      let segments: Segment[] = [];

      for await (const frame of animation) {
        if (frame instanceof WaitFrame) {
          if (visible === null) {
            leadingWait += frame.duration;
            continue;
          }
        } else {
          if (visible === null && leadingWait > 0) {
            yield new WaitFrame(leadingWait);
          }
          visible = visibleColoursOf(frame);
        }

        let remaining = frame.duration;
        while (remaining > 0) {
          const sliceEnd = Math.round((sliceIndex + 1) * SLICE);
          const take = Math.min(remaining, sliceEnd - cursor);
          if (take > 0) {
            segments.push({ colours: visible, duration: take });
            cursor += take;
            remaining -= take;
          }
          if (cursor >= sliceEnd) {
            if (sliceEnd > sliceStart) {
              yield buildAveragedFrame(segments, sliceEnd - sliceStart);
            }
            segments = [];
            sliceStart = sliceEnd;
            sliceIndex += 1;
          }
        }
      }

      if (visible === null) {
        if (leadingWait > 0) {
          yield new WaitFrame(leadingWait);
        }
        return;
      }

      // Final partial slice.
      const tail = cursor - sliceStart;
      if (segments.length > 0 && tail >= 1) {
        yield buildAveragedFrame(segments, tail);
      }
    },
  };
}

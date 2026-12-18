import { describe, it, expect } from 'vitest';
import { convertSimpleFramesToComplexFrame } from './convert-simple-frames-to-complex-frame';
import { SimpleFrame } from '../frame/simple-frame';
import { ComplexFrame } from '../frame/complex-frame';
import { asyncCollect } from './iterate';
import type { RgbTuple } from '../../types';

const RED: RgbTuple = [255, 0, 0];
const GREEN: RgbTuple = [0, 255, 0];
const BLUE: RgbTuple = [0, 0, 255];
const WHITE: RgbTuple = [255, 255, 255];
const MAGENTA: RgbTuple = [255, 0, 255];
const BLACK: RgbTuple = [0, 0, 0];

const MAX_FRAMES = 100;

/** Collects `[colors, duration]` pairs, failing instead of hanging on a runaway iterator. */
function collect(frames: Iterable<ComplexFrame>): [RgbTuple[], number][] {
  const result: [RgbTuple[], number][] = [];
  for (const frame of frames) {
    if (result.length >= MAX_FRAMES) {
      throw new Error(`more than ${MAX_FRAMES} frames produced`);
    }
    result.push([frame.colors, frame.duration]);
  }
  return result;
}

describe('convertSimpleFramesToComplexFrame1', () => {
  it('converts simple frames to a single complex frame', async () => {
    const sf1 = [new SimpleFrame([1, 1, 1], 10)];
    const sf2 = [new SimpleFrame([2, 2, 2], 10)];
    const frames: ComplexFrame[] = await asyncCollect(
      convertSimpleFramesToComplexFrame([sf1, sf2]),
    );
    expect(frames).toHaveLength(1);
    expect(frames[0].duration).toBe(10);
    expect(frames[0].colors).toEqual([
      [1, 1, 1],
      [2, 2, 2],
    ]);
  });

  it('converts few simple frames to a few complex frame', async () => {
    const sf1 = [new SimpleFrame([1, 1, 1], 10), new SimpleFrame([2, 2, 2], 10)];
    const sf2 = [new SimpleFrame([3, 3, 3], 20)];
    const frames: ComplexFrame[] = await asyncCollect(
      convertSimpleFramesToComplexFrame([sf1, sf2]),
    );
    expect(frames).toHaveLength(2);
    const [firstFrame, secondFrame] = frames;
    expect(firstFrame.duration).toBe(10);
    expect(firstFrame.colors).toEqual([
      [1, 1, 1],
      [3, 3, 3],
    ]);
    expect(secondFrame.duration).toBe(10);
    expect(secondFrame.colors).toEqual([
      [2, 2, 2],
      [3, 3, 3],
    ]);
  });

  // Rule 2 (cut policy): when LED 0 changes at t=20, LED 1 - whose frame started at the previous
  // boundary and still has a next frame - is cut over to its next frame as well, and that next
  // frame's first slice is capped to the step that caused the cut (20 ms). LED 1 therefore runs
  // out at t=40 and shows the end fill while LED 0 plays its last frame.
  it('converts frames of unequal length', () => {
    const sf1 = [
      new SimpleFrame([1, 1, 1], 20),
      new SimpleFrame([2, 2, 2], 20),
      new SimpleFrame([3, 3, 3], 20),
    ];
    const sf2 = [new SimpleFrame([4, 4, 4], 30), new SimpleFrame([5, 5, 5], 30)];
    expect(collect(convertSimpleFramesToComplexFrame([sf1, sf2]))).toEqual([
      [
        [
          [1, 1, 1],
          [4, 4, 4],
        ],
        20,
      ],
      [
        [
          [2, 2, 2],
          [5, 5, 5],
        ],
        20,
      ],
      [
        [
          [3, 3, 3],
          [0, 0, 0],
        ],
        20,
      ],
    ]);
  });

  describe('end fill', () => {
    const red = new SimpleFrame([255, 0, 0], 10);
    const green = new SimpleFrame([0, 255, 0], 20);

    it('shows the fill color on a LED whose track is exhausted', () => {
      expect(collect(convertSimpleFramesToComplexFrame([[red], [green]], BLUE))).toEqual([
        [[RED, GREEN], 10],
        [[BLUE, GREEN], 10],
      ]);
    });

    it('defaults the fill color to black', () => {
      expect(collect(convertSimpleFramesToComplexFrame([[red], [green]]))).toEqual([
        [[RED, GREEN], 10],
        [[BLACK, GREEN], 10],
      ]);
    });

    it('shows the fill color on an initially empty track', () => {
      expect(collect(convertSimpleFramesToComplexFrame([[], [green]], BLUE))).toEqual([
        [[BLUE, GREEN], 20],
      ]);
    });
  });

  describe('zero-duration frames', () => {
    it('skips a leading zero-duration frame and shows the following one', () => {
      const led0 = [
        new SimpleFrame(WHITE, 0),
        new SimpleFrame(GREEN, 10),
        new SimpleFrame(MAGENTA, 10),
      ];
      const led1 = [new SimpleFrame(BLUE, 20)];
      expect(collect(convertSimpleFramesToComplexFrame([led0, led1]))).toEqual([
        [[GREEN, BLUE], 10],
        [[MAGENTA, BLUE], 10],
      ]);
    });

    it('continues past a zero-duration frame in the middle of a track', () => {
      const led0 = [
        new SimpleFrame(RED, 10),
        new SimpleFrame(WHITE, 0),
        new SimpleFrame(GREEN, 10),
        new SimpleFrame(MAGENTA, 10),
      ];
      const led1 = [new SimpleFrame(BLUE, 30)];
      expect(collect(convertSimpleFramesToComplexFrame([led0, led1]))).toEqual([
        [[RED, BLUE], 10],
        [[GREEN, BLUE], 10],
        [[MAGENTA, BLUE], 10],
      ]);
    });

    it('finishes without frames when every frame has zero duration', () => {
      const led0 = [new SimpleFrame(RED, 0), new SimpleFrame(GREEN, 0)];
      const led1 = [new SimpleFrame(BLUE, 0)];
      expect(collect(convertSimpleFramesToComplexFrame([led0, led1]))).toEqual([]);
    });
  });
});

import { describe, it, expect } from 'vitest';
import { morphMany } from './morph-many';
import { RgbTuple } from '../../types';
import { assert } from 'tsafe';
import { Animation } from '../animation-description';
import { asyncCollect } from '../helpers/iterate';
import { SimpleFrame } from '../frame/simple-frame';

function collapseRgb([r, g, b]: RgbTuple) {
  assert(r === g);
  assert(g === b);
  return r;
}

describe('morphMany', () => {
  it('yields correct number of frames and colors for custom steps', () => {
    const tuples = [
      [0, 0, 0],
      [200, 200, 200],
      [100, 100, 100],
    ] satisfies RgbTuple[];
    const frames = Array.from(morphMany(tuples, 1000, 10));
    expect(frames.map((f) => collapseRgb(f.rgb))).toEqual([
      0, 50, 100, 150, 200, 200, 175, 150, 125, 100,
    ]);
    for (const frame of frames) {
      expect(frame.duration).toBe(100);
    }
  });

  it('takes as much time as it should', () => {
    const tuples = [
      [0, 0, 0],
      [255, 0, 0],
      [0, 255, 0],
      [0, 0, 255],
      [255, 255, 0],
      [255, 0, 255],
      [0, 255, 255],
    ] satisfies RgbTuple[];
    const frames = Array.from(morphMany(tuples, 5000));
    const totalDuration = frames.reduce((acc, frame) => acc + frame.duration, 0);
    expect(totalDuration).below(5000 * 1.05);
    expect(totalDuration).above(5000 * 0.95);
  });

  it('splits a nondivisible allocation with endpoints and exact whole-ms timing', () => {
    const tuples = [
      [0, 0, 0],
      [200, 200, 200],
      [100, 100, 100],
    ] satisfies RgbTuple[];
    const frames = Array.from(morphMany(tuples, 1000, 7));
    expect(frames.map((f) => collapseRgb(f.rgb))).toEqual([0, 67, 133, 200, 200, 150, 100]);
    expect(frames.map((f) => f.duration)).toEqual([142, 143, 143, 143, 143, 143, 143]);
  });

  it('passes through distinct intermediate colors without black frames', () => {
    const frames = Array.from(
      morphMany(
        [
          [255, 0, 0],
          [0, 255, 0],
          [0, 0, 255],
        ],
        300,
        6,
      ),
    );
    expect(frames.map((f) => [f.rgb, f.duration])).toEqual([
      [[255, 0, 0], 50],
      [[128, 128, 0], 50],
      [[0, 255, 0], 50],
      [[0, 255, 0], 50],
      [[0, 128, 128], 50],
      [[0, 0, 255], 50],
    ]);
  });

  it('rejects fewer than two steps per segment before yielding frames', () => {
    expect(() => Animation.morphMany(['red', 'green', 'blue'], 100, 2)).toThrowError(
      /at least 4 steps/,
    );
    expect(() =>
      morphMany(
        [
          [0, 0, 0],
          [255, 255, 255],
        ],
        100,
        1,
      ),
    ).toThrowError(/at least 2 steps/);
  });

  it('default steps for a short multi-color path keep all colors and the total time', async () => {
    const frames = (await asyncCollect(
      Animation.morphMany(['red', 'green', 'blue'], 60),
    )) as SimpleFrame[];
    expect(frames.map((f) => [f.rgb, f.duration])).toEqual([
      [[255, 0, 0], 15],
      [[0, 128, 0], 15],
      [[0, 128, 0], 15],
      [[0, 0, 255], 15],
    ]);
  });
});

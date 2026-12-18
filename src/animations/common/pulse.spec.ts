import { describe, it, expect } from 'vitest';
import { pulse } from './pulse';
import { Animation } from '../animation-description';
import { AnimationBuilder } from '../animation-builder';
import { asyncCollect } from '../helpers/iterate';
import { SimpleFrame } from '../frame/simple-frame';
import type { Frame } from '../frame/frame';

function simple(frames: Frame[]): SimpleFrame[] {
  return frames.map((f) => {
    if (!(f instanceof SimpleFrame)) throw new Error(`Expected SimpleFrame, got ${String(f)}`);
    return f;
  });
}

const totalDuration = (frames: { duration: number }[]) =>
  frames.reduce((acc, f) => acc + f.duration, 0);

describe('pulse', () => {
  it('fades a mixed color up and down proportionally over exactly the requested time', async () => {
    const frames = simple(await asyncCollect(Animation.pulse([32, 64, 128], 100, 4)));
    expect(frames.map((f) => f.rgb)).toEqual([
      [0, 0, 0],
      [8, 16, 32],
      [16, 32, 64],
      [24, 48, 96],
      [32, 64, 128],
      [24, 48, 96],
      [16, 32, 64],
      [8, 16, 32],
      [0, 0, 0],
    ]);
    expect(totalDuration(frames)).toBe(100);
    for (const f of frames) {
      expect([11, 12]).toContain(f.duration);
    }
  });

  it('rounds fractional steps down and still emits a full pulse', () => {
    const frames = [...pulse([200, 100, 0], { overMs: 500, steps: 2.9 })];
    expect(frames.map((f) => f.rgb)).toEqual([
      [0, 0, 0],
      [100, 50, 0],
      [200, 100, 0],
      [100, 50, 0],
      [0, 0, 0],
    ]);
    expect(frames.map((f) => f.duration)).toEqual([100, 100, 100, 100, 100]);
  });

  it('with default steps reaches the full color, ends black and keeps the total time', async () => {
    const frames = simple(await asyncCollect(Animation.pulse('red', 1000)));
    expect(frames[0].rgb).toEqual([0, 0, 0]);
    expect(frames.at(-1)!.rgb).toEqual([0, 0, 0]);
    expect(frames.map((f) => f.rgb)).toContainEqual([255, 0, 0]);
    expect(totalDuration(frames)).toBe(1000);
    // ~30 FPS: frames well above the 10 ms floor
    for (const f of frames) expect(f.duration).toBeGreaterThanOrEqual(30);
  });

  it('builder addPulse with default steps produces the same pulse as Animation.pulse', async () => {
    const fromBuilder = simple(
      await asyncCollect(new AnimationBuilder().addPulse('blue', 200).build()),
    );
    const direct = simple(await asyncCollect(Animation.pulse('blue', 200)));
    expect(fromBuilder.map((f) => [f.rgb, f.duration])).toEqual(
      direct.map((f) => [f.rgb, f.duration]),
    );
    expect(fromBuilder.map((f) => f.rgb)).toEqual([
      [0, 0, 0],
      [0, 0, 128],
      [0, 0, 255],
      [0, 0, 128],
      [0, 0, 0],
    ]);
    expect(totalDuration(fromBuilder)).toBe(200);
  });

  it('builder addPulse with explicit steps emits 2 * steps + 1 frames', async () => {
    const frames = simple(
      await asyncCollect(new AnimationBuilder().addPulse([0, 100, 0], 200, 2).build()),
    );
    expect(frames.map((f) => f.rgb)).toEqual([
      [0, 0, 0],
      [0, 50, 0],
      [0, 100, 0],
      [0, 50, 0],
      [0, 0, 0],
    ]);
    expect(frames.map((f) => f.duration)).toEqual([40, 40, 40, 40, 40]);
  });

  it('repeated pulse keeps color and timing in every repetition', async () => {
    const frames = simple(await asyncCollect(Animation.pulse([40, 80, 120], 150, 2, 3)));
    const once = [
      [[0, 0, 0], 30],
      [[20, 40, 60], 30],
      [[40, 80, 120], 30],
      [[20, 40, 60], 30],
      [[0, 0, 0], 30],
    ];
    expect(frames.map((f) => [f.rgb, f.duration])).toEqual([...once, ...once, ...once]);
  });

  describe('FPS check counts frames of both halves', () => {
    it('rejects a pulse whose rising half alone would be fine', () => {
      // 4 steps per half -> 9 frames over 80 ms = 8.9 ms per frame
      expect(() => pulse([255, 0, 0], { overMs: 80, steps: 4 })).toThrowError(/timePerFrame/);
    });

    it('accepts the same steps when all frames fit the 10 ms floor', () => {
      const frames = [...pulse([255, 0, 0], { overMs: 90, steps: 4 })];
      expect(frames.map((f) => f.duration)).toEqual(Array(9).fill(10));
    });

    it('rejects a pulse too short for even a single step with default steps', () => {
      // default -> 1 step -> 3 frames over 20 ms
      expect(() => Animation.pulse('red', 20)).toThrowError(/timePerFrame/);
    });

    it('accepts the shortest default pulse that fits the 10 ms floor', () => {
      const frames = [...pulse([255, 0, 0], { overMs: 30 })];
      expect(frames.map((f) => [f.rgb, f.duration])).toEqual([
        [[0, 0, 0], 10],
        [[255, 0, 0], 10],
        [[0, 0, 0], 10],
      ]);
    });
  });
});

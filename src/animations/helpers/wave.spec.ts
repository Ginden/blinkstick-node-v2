import { describe, it, expect } from 'vitest';
import { ComplexFrame, wave, WaveOptions } from '../../index';
import { SimpleFrame } from '../../index';
import { asyncCollect } from './iterate';

describe(wave.name, () => {
  it('throws if ledCount <= 0', () => {
    expect(() => wave([], { ledCount: 0, lagMs: 100 })).toThrowError(
      'ledCount must be greater than 0',
    );
  });
  it('throws if lagMs < 0', () => {
    expect(() => wave([], { ledCount: 1, lagMs: -1 })).toThrowError(
      'lagMs must be greater than or equal to 0',
    );
  });

  const frameDurations = Array.from({ length: 3 }, () => (50 + Math.random() * 1000) | 0).sort(
    (a, b) => a - b,
  );

  const lags = Array.from({ length: 3 }, () => (10 + Math.random() * Math.random() * 300) | 0).sort(
    (a, b) => a - b,
  );

  for (const ledCount of [2, 4, 8, 16]) {
    for (const frameDuration of frameDurations) {
      for (const lagMs of lags)
        it(`Correctly applies wave effect (ledCount=${ledCount}, frameDuration=${frameDuration}, lagMs=${lagMs})`, async () => {
          const animation = [
            new SimpleFrame([255, 0, 0], frameDuration),
            new SimpleFrame([0, 0, 0], frameDuration),
          ];
          const options = { ledCount, lagMs, fillWith: [0, 0, 0] } satisfies WaveOptions;
          const frames = await asyncCollect(wave(animation, options));
          for (const f of frames) {
            expect(f).toBeInstanceOf(ComplexFrame);
            expect(f.colors).toHaveLength(ledCount);
          }
          const totalDuration = frames.reduce((acc, frame) => acc + frame.duration, 0);
          // 200 ms for the animation + but X th animation frame starts with delay of (x-1) * 50 ms
          expect(totalDuration).toEqual(2 * frameDuration + lagMs * (ledCount - 1));

          expect(frames[0].colors).toEqual([[255, 0, 0], ...Array(ledCount - 1).fill([0, 0, 0])]);
        });
    }
  }

  describe('staggered timing', () => {
    const R = [255, 0, 0] as const;
    const B = [0, 0, 0] as const;
    const F = [0, 0, 255] as const;
    const alternating = (count: number, duration: number) =>
      Array.from(
        { length: count },
        (_, i) => new SimpleFrame(i % 2 === 0 ? [...R] : [...B], duration),
      );
    const describeFrames = (frames: ComplexFrame[]) => frames.map((f) => [f.colors, f.duration]);

    it('keeps a dense wave moving and ends with every LED in its final state', () => {
      const frames = [...wave(alternating(6, 20), { ledCount: 4, lagMs: 5 })];
      expect(frames.reduce((acc, f) => acc + f.duration, 0)).toBe(135);
      expect(frames.slice(0, 4).map((f) => [f.colors, f.duration])).toEqual([
        [[R, B, B, B], 10],
        [[R, R, R, B], 10],
        [[B, R, R, R], 10],
        [[B, B, B, R], 10],
      ]);
      expect(frames.at(-1)!.colors).toEqual([B, B, B, B]);
      for (const f of frames) expect(f.duration).toBeGreaterThanOrEqual(10);
    });

    it('with zero lag reproduces the source timing on every LED', () => {
      const src = [
        new SimpleFrame([...R], 30),
        new SimpleFrame([0, 200, 0], 40),
        new SimpleFrame([...B], 15),
      ];
      const frames = [...wave(src, { ledCount: 3, lagMs: 0 })];
      expect(describeFrames(frames)).toEqual([
        [[R, R, R], 30],
        [
          [
            [0, 200, 0],
            [0, 200, 0],
            [0, 200, 0],
          ],
          40,
        ],
        [[B, B, B], 15],
      ]);
    });

    it('preserves well-separated changes exactly, using the fill colour before each LED starts', () => {
      const frames = [...wave(alternating(2, 100), { ledCount: 3, lagMs: 50, fillWith: [...F] })];
      expect(describeFrames(frames)).toEqual([
        [[R, F, F], 50],
        [[R, R, F], 50],
        [[B, R, R], 50],
        [[B, B, R], 50],
        [[B, B, B], 50],
        [[B, B, B], 50],
      ]);
    });

    it('caps the output rate for sub-10ms changes while the wave still advances', () => {
      // 12 x 4 ms source frames, 3 ms lag -> changes every 1 ms
      const frames = [...wave(alternating(12, 4), { ledCount: 4, lagMs: 3 })];
      expect(frames.reduce((acc, f) => acc + f.duration, 0)).toBe(12 * 4 + 3 * 3);
      for (const f of frames) expect(f.duration).toBeGreaterThanOrEqual(10);
      // red reaches the last LED in some frame before the end
      expect(frames.map((f) => f.colors[3])).toContainEqual(R);
      expect(frames.at(-1)!.colors).toEqual([B, B, B, B]);
    });
  });

  describe('irregular source durations', () => {
    const A = [200, 0, 0] as const;
    const Bc = [0, 200, 0] as const;
    const C = [0, 0, 200] as const;
    const F = [9, 9, 9] as const;
    const src = [
      new SimpleFrame([...A], 25),
      new SimpleFrame([...Bc], 12),
      new SimpleFrame([...C], 30),
    ];
    const options = { ledCount: 3, lagMs: 15, fillWith: [...F] } satisfies WaveOptions;
    const expected = [
      [[A, F, F], 15],
      [[A, A, F], 10],
      [[Bc, A, F], 12],
      [[C, A, A], 15],
      [[C, C, A], 15],
      [[C, C, C], 15],
      [[C, C, C], 15],
    ];

    it('emits exact per-LED colours and durations with fill and staggered starts', () => {
      const frames = [...wave(src, options)];
      expect(frames.map((f) => [f.colors, f.duration])).toEqual(expected);
      expect(frames.reduce((acc, f) => acc + f.duration, 0)).toBe(67 + 15 * 2);
    });

    it('produces identical frames on a second traversal of the same iterable', () => {
      const iterable = wave(src, options);
      const first = [...iterable].map((f) => [f.colors, f.duration]);
      const second = [...iterable].map((f) => [f.colors, f.duration]);
      expect(first).toEqual(expected);
      expect(second).toEqual(expected);
    });
  });
});

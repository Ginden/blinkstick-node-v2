import { describe, it, expect } from 'vitest';
import { limitDuration } from './limit-duration';
import { SimpleFrame } from '../frame/simple-frame';
import { ComplexFrame } from '../frame/complex-frame';
import { WaitFrame } from '../frame/wait-frame';
import type { Frame } from '../frame/frame';
import type { FrameIterable } from '../animation-description';
import { asyncCollect } from './iterate';

describe('limitDuration', () => {
  async function* makeFrames() {
    yield new SimpleFrame([1, 1, 1], 10);
    yield new SimpleFrame([2, 2, 2], 20);
  }

  it('yields all frames unchanged if total duration <= max', async () => {
    const frames: SimpleFrame[] = [];
    for await (const frame of limitDuration(makeFrames(), 30)) {
      frames.push(frame as SimpleFrame);
    }
    expect(frames.map((f) => f.duration)).toEqual([10, 20]);
    expect(frames.map((f) => f.rgb)).toEqual([
      [1, 1, 1],
      [2, 2, 2],
    ]);
    expect(frames.reduce((a, b) => a + b.duration, 0)).toEqual(30);
  });

  it('truncates last frame if exceeding max', async () => {
    const frames: SimpleFrame[] = [];
    for await (const frame of limitDuration(makeFrames(), 15)) {
      frames.push(frame as SimpleFrame);
    }
    expect(frames.map((f) => f.duration)).toEqual([10, 5]);
    expect(frames.map((f) => f.rgb)).toEqual([
      [1, 1, 1],
      [2, 2, 2],
    ]);
  });

  class ExtraReadError extends Error {}

  type Probe = { cleanedUp: boolean; source: FrameIterable };

  // Yields `frames`, then throws on any further read. Records whether its cleanup ran.
  const sourceKinds: [string, (frames: Frame[]) => Probe][] = [
    [
      'sync',
      (frames) => {
        const probe: Probe = {
          cleanedUp: false,
          source: (function* () {
            try {
              yield* frames;
              throw new ExtraReadError();
            } finally {
              probe.cleanedUp = true;
            }
          })(),
        };
        return probe;
      },
    ],
    [
      'async',
      (frames) => {
        const probe: Probe = {
          cleanedUp: false,
          source: (async function* () {
            try {
              yield* frames;
              throw new ExtraReadError();
            } finally {
              probe.cleanedUp = true;
            }
          })(),
        };
        return probe;
      },
    ],
  ];

  describe.each(sourceKinds)('with a %s source', (_kind, makeProbe) => {
    it('finishes at an exact boundary without reading further', async () => {
      const probe = makeProbe([new WaitFrame(10)]);
      const frames = await asyncCollect(limitDuration(probe.source, 10));
      expect(frames).toHaveLength(1);
      expect(frames[0]).toBeInstanceOf(WaitFrame);
      expect(frames[0].duration).toBe(10);
      expect(probe.cleanedUp).toBe(true);
    });

    it('finishes after a simple frame truncated to the limit, keeping its color', async () => {
      const probe = makeProbe([new SimpleFrame([1, 1, 1], 4), new SimpleFrame([9, 8, 7], 30)]);
      const frames = await asyncCollect(limitDuration(probe.source, 10));
      expect(frames.map((f) => [f.constructor, f.duration])).toEqual([
        [SimpleFrame, 4],
        [SimpleFrame, 6],
      ]);
      expect((frames[1] as SimpleFrame).rgb).toEqual([9, 8, 7]);
      expect(probe.cleanedUp).toBe(true);
    });

    it('finishes after a complex frame truncated to the limit, keeping its colors', async () => {
      const colors: [number, number, number][] = [
        [1, 2, 3],
        [4, 5, 6],
      ];
      const probe = makeProbe([new ComplexFrame(colors, 30)]);
      const frames = await asyncCollect(limitDuration(probe.source, 10));
      expect(frames).toHaveLength(1);
      expect(frames[0]).toBeInstanceOf(ComplexFrame);
      expect(frames[0].duration).toBe(10);
      expect((frames[0] as ComplexFrame).colors).toEqual(colors);
      expect(probe.cleanedUp).toBe(true);
    });

    it('propagates a source error raised before the limit is reached', async () => {
      const probe = makeProbe([new WaitFrame(5)]);
      await expect(asyncCollect(limitDuration(probe.source, 10))).rejects.toBeInstanceOf(
        ExtraReadError,
      );
    });
  });
});

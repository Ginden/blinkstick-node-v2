import { describe, it, expect } from 'vitest';
import { repeat } from '../../index';
import { SimpleFrame } from '../../index';
import { asyncCollect } from './iterate';
import type { Frame } from '../frame/frame';

describe('repeat', () => {
  async function* base() {
    yield new SimpleFrame([1, 1, 1], 10);
    yield new SimpleFrame([2, 2, 2], 20);
  }

  it('throws if times <= 0', () => {
    expect(() => repeat(base(), 0)).toThrowError();
  });

  it('returns the same animation for times=1', async () => {
    const frames: SimpleFrame[] = [];
    for await (const frame of repeat(base(), 1)) {
      frames.push(frame as SimpleFrame);
    }
    expect(frames.map((f) => f.rgb)).toEqual([
      [1, 1, 1],
      [2, 2, 2],
    ]);
  });

  it('repeats the animation twice for times=2', async () => {
    // This one fails
    const frames: SimpleFrame[] = (await asyncCollect(repeat(() => base(), 2))) as SimpleFrame[];
    const actual = frames.map((f) => f.rgb);
    const expected = [
      [1, 1, 1],
      [2, 2, 2],
      [1, 1, 1],
      [2, 2, 2],
    ] as const;

    expect(actual.length).toEqual(expected.length);

    expect(actual).toEqual(expected);
  });

  describe('with times=Infinity', () => {
    const MAX_PASSES = 50;

    class TooManyPassesError extends Error {}

    // Guards against the regression (restarting an empty source forever) by failing instead of hanging.
    function boundedFactory<T>(makePass: (pass: number) => T): () => T {
      let passes = 0;
      return () => {
        passes += 1;
        if (passes > MAX_PASSES) {
          throw new TooManyPassesError(`source restarted ${passes} times`);
        }
        return makePass(passes);
      };
    }

    it('terminates on an empty synchronous source', async () => {
      const frames = await asyncCollect(
        repeat(
          boundedFactory(() => [] as Frame[]),
          Infinity,
        ),
      );
      expect(frames).toEqual([]);
    });

    it('terminates on an empty asynchronous source', async () => {
      const factory = boundedFactory(() =>
        (async function* (): AsyncGenerator<Frame> {
          // yields nothing
        })(),
      );
      const frames = await asyncCollect(repeat(factory, Infinity));
      expect(frames).toEqual([]);
    });

    it('terminates on an empty reusable iterable passed directly', async () => {
      const getIterator = boundedFactory(() => [][Symbol.iterator]());
      const iterable: Iterable<Frame> = { [Symbol.iterator]: getIterator };
      const frames = await asyncCollect(repeat(iterable, Infinity));
      expect(frames).toEqual([]);
    });

    it('terminates when the source becomes empty after a successful pass', async () => {
      const factory = boundedFactory((pass) =>
        pass === 1 ? [new SimpleFrame([7, 7, 7], 10), new SimpleFrame([8, 8, 8], 5)] : [],
      );
      const frames = (await asyncCollect(repeat(factory, Infinity))) as SimpleFrame[];
      expect(frames.map((f) => [f.rgb, f.duration])).toEqual([
        [[7, 7, 7], 10],
        [[8, 8, 8], 5],
      ]);
    });

    it('keeps repeating a nonempty source and cleans it up when the consumer stops', async () => {
      let finalized = 0;
      const factory = () =>
        (async function* () {
          try {
            yield new SimpleFrame([1, 1, 1], 10);
            yield new SimpleFrame([2, 2, 2], 20);
          } finally {
            finalized += 1;
          }
        })();
      const iterator = repeat(factory, Infinity)[Symbol.asyncIterator]();
      const colors: unknown[] = [];
      for (let i = 0; i < 7; i++) {
        const { value, done } = await iterator.next();
        expect(done).toBe(false);
        colors.push((value as SimpleFrame).rgb);
      }
      expect(colors).toEqual([
        [1, 1, 1],
        [2, 2, 2],
        [1, 1, 1],
        [2, 2, 2],
        [1, 1, 1],
        [2, 2, 2],
        [1, 1, 1],
      ]);
      // 3 passes completed normally, the 4th is in progress.
      expect(finalized).toBe(3);

      await iterator.return!();
      expect(finalized).toBe(4);
      expect(await iterator.next()).toEqual({ done: true, value: undefined });
    });
  });

  it('repeats a synchronous array the requested number of times in order', async () => {
    const source = [new SimpleFrame([1, 1, 1], 10), new SimpleFrame([2, 2, 2], 20)];
    const frames = (await asyncCollect(repeat(source, 3))) as SimpleFrame[];
    expect(frames.map((f) => [f.rgb, f.duration])).toEqual([
      [[1, 1, 1], 10],
      [[2, 2, 2], 20],
      [[1, 1, 1], 10],
      [[2, 2, 2], 20],
      [[1, 1, 1], 10],
      [[2, 2, 2], 20],
    ]);
  });
});

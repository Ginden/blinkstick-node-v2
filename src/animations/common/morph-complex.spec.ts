import { describe, it, expect } from 'vitest';
import { morphBetweenComplexFrames, morphComplex } from './morph-complex';
import { SimpleFrame } from '../frame/simple-frame';
import { asyncCollect } from '../helpers/iterate';
import { ComplexFrame } from '../frame/complex-frame';
import { AnimationBuilder } from '../animation-builder';
import type { Frame } from '../frame/frame';
import type { RgbTuple } from '../../types';

function describeFrame(f: Frame): [RgbTuple | RgbTuple[], number] {
  if (f instanceof ComplexFrame) return [f.colors, f.duration];
  if (f instanceof SimpleFrame) return [f.rgb, f.duration];
  throw new Error(`Unexpected frame ${String(f)}`);
}

describe('morphComplex', () => {
  const blackFrame = SimpleFrame.colorAndDuration('black', 100);
  const whiteFrame = SimpleFrame.colorAndDuration('white', 100);

  it('throws if steps <= 0', () => {
    expect(() => morphComplex([blackFrame], [whiteFrame], 100, 0)).toThrowError();
  });

  it('yields correct frames and colors for SimpleFrames', async () => {
    const frames = await asyncCollect(morphComplex([blackFrame], [whiteFrame], 100, 5));

    // This one passes
    expect(frames.map((f) => (f as SimpleFrame).rgb[0])).toEqual([0, 42, 85, 127, 170, 212, 255]);

    // This one fails with frames.length = 9
    expect(frames).toHaveLength(7);
  });

  it(`yields correct number of frames and colors for ComplexFrames`, async () => {
    const complexFrame1 = new ComplexFrame(
      [
        [0, 0, 0],
        [240, 0, 0],
      ],
      100,
    );
    const complexFrame2 = new ComplexFrame(
      [
        [240, 0, 0],
        [0, 0, 0],
      ],
      100,
    );

    const frames = await asyncCollect(morphComplex([complexFrame1], [complexFrame2], 100, 1));
    expect(frames).toHaveLength(3);
  });
});

describe('morphComplex direction and steps', () => {
  const black = SimpleFrame.colorAndDuration('black', 100);
  const white = SimpleFrame.colorAndDuration('white', 100);
  const grey = (v: number): RgbTuple => [v, v, v];

  it('morphs black to white forward through the requested number of steps', async () => {
    const frames = await asyncCollect(morphComplex([black], [white], 240, 3));
    expect(frames.map(describeFrame)).toEqual([
      [grey(0), 100],
      [grey(63), 80],
      [grey(127), 80],
      [grey(191), 80],
      [grey(255), 100],
    ]);
  });

  it('morphs complex to complex forward with distinct LED colors', async () => {
    const from = new ComplexFrame(
      [
        [0, 0, 0],
        [200, 0, 0],
      ],
      50,
    );
    const to = new ComplexFrame(
      [
        [0, 200, 0],
        [0, 0, 100],
      ],
      70,
    );
    const frames = await asyncCollect(morphComplex([from], [to], 300, 3));
    expect(frames.map(describeFrame)).toEqual([
      [from.colors, 50],
      [
        [
          [0, 50, 0],
          [150, 0, 25],
        ],
        100,
      ],
      [
        [
          [0, 100, 0],
          [100, 0, 50],
        ],
        100,
      ],
      [
        [
          [0, 150, 0],
          [50, 0, 75],
        ],
        100,
      ],
      [to.colors, 70],
    ]);
    expect(frames.at(-1)).toBe(to);
  });

  it('morphs simple source to complex target', async () => {
    const to = new ComplexFrame(
      [
        [200, 0, 0],
        [0, 0, 200],
      ],
      60,
    );
    const frames = await asyncCollect(morphComplex([black], [to], 100, 1));
    expect(frames.map(describeFrame)).toEqual([
      [grey(0), 100],
      [
        [
          [100, 0, 0],
          [0, 0, 100],
        ],
        100,
      ],
      [to.colors, 60],
    ]);
  });

  it('morphs complex source to simple target', async () => {
    const from = new ComplexFrame(
      [
        [200, 0, 0],
        [0, 0, 200],
      ],
      60,
    );
    const frames = await asyncCollect(morphComplex([from], [white], 100, 1));
    expect(frames.map(describeFrame)).toEqual([
      [from.colors, 60],
      [
        [
          [227, 127, 127],
          [127, 127, 227],
        ],
        100,
      ],
      [grey(255), 100],
    ]);
  });

  it('rejects incompatible LED counts before emitting any transition frame', async () => {
    const from = new ComplexFrame([[10, 10, 10]], 50);
    const to = new ComplexFrame(
      [
        [0, 0, 0],
        [0, 0, 0],
      ],
      50,
    );
    const emitted: Frame[] = [];
    const run = async () => {
      for await (const f of morphComplex([from], [to], 100, 2)) emitted.push(f);
    };
    await expect(run()).rejects.toThrowError(/LED count/);
    // only the source frame got through
    expect(emitted).toEqual([from]);
  });

  it('builder morphToColor keeps source frames first, then transition, then target', async () => {
    const frames = await asyncCollect(
      AnimationBuilder.startWithColor([0, 0, 200], 50).morphToColor([200, 0, 0], 100).build(),
    );
    const described = frames.map(describeFrame);
    expect(described[0]).toEqual([[0, 0, 200], 50]);
    expect(described.at(-1)).toEqual([[200, 0, 0], 100]);
    const transition = described.slice(1, -1);
    expect(transition).toEqual([
      [[50, 0, 150], 33],
      [[100, 0, 100], 33],
      [[150, 0, 50], 34],
    ]);
  });

  it('builder smoothTransitionToAnimation morphs towards the appended animation', async () => {
    const frames = await asyncCollect(
      AnimationBuilder.startWithBlack(30)
        .smoothTransitionToAnimation([SimpleFrame.colorAndDuration([0, 120, 0], 40)], 120, 3)
        .build(),
    );
    expect(frames.map(describeFrame)).toEqual([
      [grey(0), 30],
      [[0, 30, 0], 40],
      [[0, 60, 0], 40],
      [[0, 90, 0], 40],
      [[0, 120, 0], 40],
    ]);
  });
});

describe(morphBetweenComplexFrames.name, () => {
  it('morphs between two complex frames', () => {
    const complexFrame1 = new ComplexFrame(
      [
        [0, 0, 0],
        [240, 0, 0],
      ],
      100,
    );
    const complexFrame2 = new ComplexFrame(
      [
        [240, 0, 0],
        [0, 0, 0],
      ],
      100,
    );
    const frames = [...morphBetweenComplexFrames(complexFrame1, complexFrame2, 100, 2)];
    expect(frames).toHaveLength(2);
    expect(frames[0].colors).toEqual([
      [80, 0, 0],
      [160, 0, 0],
    ]);
    expect(frames[0].duration).toEqual(50);
    expect(frames[1].colors).toEqual([
      [160, 0, 0],
      [80, 0, 0],
    ]);
    expect(frames[1].duration).toEqual(50);
  });

  it('short builder morphToColor with default steps still transitions in whole frames', async () => {
    const frames = await asyncCollect(
      AnimationBuilder.startWithBlack(20).morphToColor([0, 0, 200], 20).build(),
    );
    expect(frames.map(describeFrame)).toEqual([
      [[0, 0, 0], 20],
      [[0, 0, 100], 20],
      [[0, 0, 200], 20],
    ]);
  });
});

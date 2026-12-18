import { describe, it, expect } from 'vitest';
import { smoothFps } from './smooth-fps';
import { SimpleFrame } from '../frame/simple-frame';
import { ComplexFrame } from '../frame/complex-frame';
import { WaitFrame } from '../frame/wait-frame';
import type { Frame } from '../frame/frame';
import type { FrameIterable } from '../animation-description';
import type { RgbTuple } from '../../types';

const RED: RgbTuple = [255, 0, 0];
const GREEN: RgbTuple = [0, 255, 0];
const BLUE: RgbTuple = [0, 0, 255];

const MAX_FRAMES = 1000;

/** Collects frames, failing instead of hanging on a runaway iterator. */
async function collect(frames: AsyncIterable<Frame>): Promise<Frame[]> {
  const result: Frame[] = [];
  for await (const frame of frames) {
    if (result.length >= MAX_FRAMES) {
      throw new Error(`more than ${MAX_FRAMES} frames produced`);
    }
    result.push(frame);
  }
  return result;
}

function describeFrame(frame: Frame): [string, unknown, number] {
  if (frame instanceof SimpleFrame) return ['simple', frame.rgb, frame.duration];
  if (frame instanceof ComplexFrame) return ['complex', frame.colors, frame.duration];
  return ['wait', null, frame.duration];
}

const totalDuration = (frames: Frame[]) => frames.reduce((sum, f) => sum + f.duration, 0);

describe('smoothFps', () => {
  it('splits a 1000 ms frame at 60 FPS into 60 integer slices totalling exactly 1000 ms', async () => {
    const frames = await collect(smoothFps([new SimpleFrame(RED, 1000)], 60));

    expect(frames).toHaveLength(60);
    expect(totalDuration(frames)).toBe(1000);
    expect(new Set(frames.map((f) => f.duration))).toEqual(new Set([16, 17]));
    expect(frames.map((f) => describeFrame(f).slice(0, 2))).toEqual(
      Array.from({ length: 60 }, () => ['simple', RED]),
    );
  });

  it('emits the remainder of a nondivisible duration as a final partial slice', async () => {
    const source: FrameIterable = [new SimpleFrame(RED, 1005), new SimpleFrame(BLUE, 5)];
    const frames = await collect(smoothFps(source, 60));

    expect(frames).toHaveLength(61);
    expect(totalDuration(frames)).toBe(1010);
    expect(describeFrame(frames[59])).toEqual(['simple', RED, 17]);
    expect(describeFrame(frames[60])).toEqual(['simple', [128, 0, 128], 10]);
  });

  it('fills a wait with the preceding colour, not a later one', async () => {
    const source: FrameIterable = [
      new SimpleFrame(RED, 10),
      new WaitFrame(5),
      new SimpleFrame(BLUE, 5),
    ];
    const frames = await collect(smoothFps(source, 50));

    expect(frames.map(describeFrame)).toEqual([['simple', [191, 0, 64], 20]]);
  });

  it('fills a wait with the preceding per-LED colours', async () => {
    const source: FrameIterable = [
      new ComplexFrame([RED, GREEN], 10),
      new WaitFrame(5),
      new ComplexFrame([BLUE, BLUE], 5),
    ];
    const frames = await collect(smoothFps(source, 50));

    expect(frames.map(describeFrame)).toEqual([
      [
        'complex',
        [
          [191, 0, 64],
          [0, 191, 64],
        ],
        20,
      ],
    ]);
  });

  it('produces nothing for an empty source', async () => {
    expect(await collect(smoothFps([], 60))).toEqual([]);
  });

  it('finishes on a source containing only zero-duration frames', async () => {
    const frames = await collect(
      smoothFps([new SimpleFrame(RED, 0), new ComplexFrame([BLUE, GREEN], 0)], 60),
    );
    expect(frames).toEqual([]);
  });

  it('keeps the device state during a leading wait instead of averaging it with black', async () => {
    const source: FrameIterable = [new WaitFrame(30), new SimpleFrame(RED, 20)];
    const frames = await collect(smoothFps(source, 50));

    expect(frames.map(describeFrame)).toEqual([
      ['wait', null, 30],
      ['simple', RED, 20],
    ]);
  });

  it('passes a wait-only source through as a wait', async () => {
    const frames = await collect(smoothFps([new WaitFrame(10), new WaitFrame(25)], 50));
    expect(frames.map(describeFrame)).toEqual([['wait', null, 35]]);
  });
});
